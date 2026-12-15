package com.oran.twin.service;

import com.jcraft.jsch.ChannelExec;
import com.jcraft.jsch.JSch;
import com.jcraft.jsch.Session;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

@Service
public class RadioControlSshService {
    private final String host, username, password, sudoPassword, knownHosts;
    private final int port, timeoutSeconds;
    static final String COMMAND = "cd \"$HOME/ran_emulator_test\" && sudo -S -p '' -- ./send_ctrl_510.sh";

    public RadioControlSshService(
            @Value("${radio-control.host:140.96.102.193}") String host,
            @Value("${radio-control.port:22}") int port,
            @Value("${radio-control.username:k200}") String username,
            @Value("${radio-control.password:}") String password,
            @Value("${radio-control.sudo-password:}") String sudoPassword,
            @Value("${radio-control.known-hosts:${user.home}/.ssh/known_hosts}") String knownHosts,
            @Value("${radio-control.timeout-seconds:30}") int timeoutSeconds) {
        this.host = host; this.port = port; this.username = username; this.password = password;
        this.sudoPassword = sudoPassword.isEmpty() ? password : sudoPassword;
        this.knownHosts = knownHosts; this.timeoutSeconds = Math.max(1, timeoutSeconds);
    }

    public String execute() throws Exception {
        return runCommand(COMMAND, true);
    }

    /** The validated JSON travels as base64 data; no editor input becomes shell code. */
    public String execute(String payload) throws Exception {
        return runCommand(dynamicCommand(payload), true);
    }

    public String executeIm(String action) throws Exception {
        return runCommand(imCommand(action), true, false, "Interference Management");
    }

    static String imCommand(String action) {
        String script = switch (action == null ? "" : action) {
            case "enable" -> "./imctrl_enhance_ue_rule.sh";
            case "disable" -> "./imctrl_stop.sh";
            default -> throw new IllegalArgumentException("IM action 必須為 enable 或 disable");
        };
        return "cd \"$HOME/ran_emulator_test\" && sudo -S -p '' -- " + script;
    }

    static String dynamicCommand(String payload) {
        String python = """
                import base64,json,subprocess,sys,urllib.request
                payload=base64.b64decode(sys.argv[1],validate=True)
                services=json.loads(subprocess.check_output(['kubectl','get','services','-A','-o','json']))
                targets=[s for s in services['items'] if 'ricxapp-radio-control' in s['metadata']['name']]
                if len(targets)!=1: raise SystemExit('Expected exactly one radio-control service')
                host=targets[0]['spec'].get('clusterIP','')
                if not host or host=='None': raise SystemExit('Radio-control service has no ClusterIP')
                endpoint=host+':9080'
                print(endpoint,flush=True)
                request=urllib.request.Request('http://'+endpoint+'/api/v1/send_ctrl',data=payload,headers={'Content-Type':'application/json'})
                with urllib.request.urlopen(request,timeout=20) as response:
                    output=response.read(65536).decode('utf-8',errors='replace')
                print(output,flush=True)
                if 'send_ctrl - OK' not in output: raise SystemExit('xApp did not confirm send_ctrl - OK')
                """;
        String encoded = java.util.Base64.getEncoder().encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return "cd \"$HOME/ran_emulator_test\" && sudo -S -p '' -- python3 -c " + shellQuote(python) + " " + encoded;
    }

    private static String shellQuote(String value) {
        return "'" + value.replace("'", "'\"'\"'") + "'";
    }

    public String readScript() throws Exception {
        return runCommand("cat \"$HOME/ran_emulator_test/send_ctrl_510.sh\"", false);
    }

    private String runCommand(String command, boolean control) throws Exception {
        return runCommand(command, control, control, "Radio Control");
    }

    private String runCommand(String command, boolean useSudo, boolean control, String label) throws Exception {
        if (username.isBlank() || password.isEmpty()) {
            throw new IllegalStateException("請設定 RADIO_CONTROL_USERNAME 與 RADIO_CONTROL_PASSWORD");
        }
        Session session = null;
        ChannelExec channel = null;
        var output = new LimitedOutput();
        var errors = new LimitedOutput();
        try {
            JSch jsch = new JSch();
            jsch.setKnownHosts(knownHosts);
            session = jsch.getSession(username, host, port);
            session.setPassword(password);
            session.setConfig("StrictHostKeyChecking", "yes");
            session.setConfig("PreferredAuthentications", "password,keyboard-interactive");
            session.connect(10000);
            channel = (ChannelExec) session.openChannel("exec");
            channel.setCommand(command);
            // Password only travels in encrypted SSH stdin; never shell arguments or logs.
            channel.setInputStream(useSudo ? new ByteArrayInputStream((sudoPassword + "\n").getBytes(StandardCharsets.UTF_8)) : null);
            channel.setOutputStream(output);
            channel.setErrStream(errors);
            channel.connect(10000);
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(timeoutSeconds);
            while (!channel.isClosed()) {
                if (System.nanoTime() >= deadline) throw new IllegalStateException(label + " 執行逾時，請檢查遠端執行狀態後再重試");
                Thread.sleep(100);
            }
            String message = redact(output.toString(StandardCharsets.UTF_8) + "\n" + errors.toString(StandardCharsets.UTF_8)).trim();
            if (channel.getExitStatus() != 0 || (control && !isSuccessful(channel.getExitStatus(), message))) {
                throw new IllegalStateException(label + " 未確認成功（exit=" + channel.getExitStatus() + "）：" + message);
            }
            return message.isBlank() ? label + " 腳本執行完成（exit=0）" : message;
        } finally {
            if (channel != null) channel.disconnect();
            if (session != null) session.disconnect();
        }
    }

    static boolean isSuccessful(int exitCode, String output) {
        return exitCode == 0 && java.util.regex.Pattern.compile("(?m)^(?:[0-9]{1,3}\\.){3}[0-9]{1,3}:9080\\s*$").matcher(output).find() && output.contains("send_ctrl - OK");
    }

    public String redact(String message) {
        if (message == null) return "SSH 執行失敗";
        if (!password.isEmpty()) message = message.replace(password, "[REDACTED]");
        if (!sudoPassword.isEmpty()) message = message.replace(sudoPassword, "[REDACTED]");
        return message;
    }

    private static class LimitedOutput extends ByteArrayOutputStream {
        @Override public synchronized void write(byte[] b, int off, int len) {
            super.write(b, off, Math.max(0, Math.min(len, 65536 - count)));
        }
        @Override public synchronized void write(int value) {
            if (count < 65536) super.write(value);
        }
    }
}
