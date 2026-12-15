package com.oran.twin.service;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class RadioControlSshServiceTest {
    @Test void requiresExitZeroAndBothSuccessMarkers() {
        String success = "10.100.95.110:9080\nsend_ctrl - OK";
        assertTrue(RadioControlSshService.isSuccessful(0, success));
        assertFalse(RadioControlSshService.isSuccessful(1, success));
        assertFalse(RadioControlSshService.isSuccessful(0, "send_ctrl - OK"));
        assertFalse(RadioControlSshService.isSuccessful(0, "10.100.95.110:9080"));
    }
    @Test void discoversAChangedServiceIpInsteadOfHardCodingIt() {
        assertTrue(RadioControlSshService.isSuccessful(0,"10.100.3.4:9080\nsend_ctrl - OK"));
    }

    @Test void dynamicTransportQuotesCodeAndPreservesJsonAsData() throws Exception {
        String payload="{\"test\":\"$(echo should-not-run); 'quoted'\"}";
        String command=RadioControlSshService.dynamicCommand(payload);
        var process=new ProcessBuilder("python3","-c","""
            import base64,shlex,sys
            parts=shlex.split(sys.argv[1])
            assert base64.b64decode(parts[-1]).decode()==sys.argv[2]
            compile(parts[-2],'<remote-radio-control>','exec')
            assert 'send_ctrl_510.sh' not in sys.argv[1]
            """,command,payload).start();
        assertEquals(0,process.waitFor(),new String(process.getErrorStream().readAllBytes()));
        assertFalse(command.contains("should-not-run"));
    }

    @Test void redactsBothPasswordsAndRejectsMissingConfigurationWithoutConnecting() {
        var service = new RadioControlSshService("140.96.102.193", 22, "", "test-secret", "sudo-secret", "/tmp/unused", 30);
        assertEquals("[REDACTED] [REDACTED]", service.redact("test-secret sudo-secret"));
        assertThrows(IllegalStateException.class, service::execute);
    }
    @Test void imCommandsUseSudoAndRejectUnrecognizedActions() {
        assertEquals("cd \"$HOME/ran_emulator_test\" && sudo -S -p '' -- ./imctrl_enhance_ue_rule.sh",RadioControlSshService.imCommand("enable"));
        assertEquals("cd \"$HOME/ran_emulator_test\" && sudo -S -p '' -- ./imctrl_stop.sh",RadioControlSshService.imCommand("disable"));
        assertThrows(IllegalArgumentException.class,()->RadioControlSshService.imCommand("enable; ls"));
        assertThrows(IllegalArgumentException.class,()->RadioControlSshService.imCommand(null));
    }
}
