package com.oran.twin.service;

import com.oran.twin.entity.PmFtpConfig;
import com.oran.twin.repository.PmFtpConfigRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.net.ftp.FTP;
import org.apache.commons.net.ftp.FTPClient;
import org.apache.commons.net.ftp.FTPFile;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.List;
import java.util.Map;

@Slf4j
@Service
@EnableScheduling
@RequiredArgsConstructor
public class IrmService {

    private final PmFtpConfigRepository repository;

    /**
     * 更新並儲存 FTP 設定
     */
    public PmFtpConfig saveOrUpdateFtpConfig(Map<String, Object> req) {
        PmFtpConfig config = PmFtpConfig.builder()
                .session(req.getOrDefault("session", "*").toString())
                .ftpip(req.getOrDefault("ftpip", "127.0.0.1").toString())
                .ftpid(req.getOrDefault("ftpid", "").toString())
                .ftpkey(req.getOrDefault("ftpkey", "").toString())
                .folderpath(req.getOrDefault("folderpath", "/").toString())
                .pmint(req.get("pmint") != null ? Integer.parseInt(req.get("pmint").toString()) : 900)
                .fmint(req.get("fmint") != null ? Integer.parseInt(req.get("fmint").toString()) : 1)
                .metric(req.getOrDefault("metric", "*").toString())
                .build();

        PmFtpConfig saved = repository.save(config);
        log.info("成功寫入 PM FTP 設定至 DB，ID: {}, SMO IP: {}", saved.getId(), saved.getFtpip());
        return saved;
    }

    /**
     * 定時任務：執行 PM FTP 數據同步
     * 每 30 秒掃描一次資料庫中的設定檔，執行數據採集作業
     */
    @Scheduled(fixedRate = 30000)
    public void triggerPmSyncJob() {
        List<PmFtpConfig> configs = repository.findAll();
        if (configs.isEmpty()) {
            return;
        }

        for (PmFtpConfig config : configs) {
            log.info("[PM Job] 開始執行 PM 檔案同步作業 -> SMO IP: {}, 路徑: {}, 週期: {}s",
                    config.getFtpip(), config.getFolderpath(), config.getPmint());

            FTPClient ftpClient = new FTPClient();
            try {
                // 1. 設定 5 秒連線超時時間（防止網路不通時卡死）
                ftpClient.setConnectTimeout(5000);
                ftpClient.setDataTimeout(5000);

                // 2. 連線至 SMO 的 FTP 伺服器
                ftpClient.connect(config.getFtpip(), 21); // 預設使用 FTP Port 21
                boolean login = ftpClient.login(config.getFtpid(), config.getFtpkey());

                if (!login) {
                    log.error("[PM Job] FTP 登入失敗！IP: {}, 帳號: {}", config.getFtpip(), config.getFtpid());
                    continue;
                }

                // 3. 開啟被動模式 (Passive Mode) 與二進位傳輸（K8s 容器環境連外必備）
                ftpClient.enterLocalPassiveMode();
                ftpClient.setFileType(FTP.BINARY_FILE_TYPE);

                // 4. 切換到 SMO 指定的 PM 檔案目錄
                if (ftpClient.changeWorkingDirectory(config.getFolderpath())) {
                    FTPFile[] files = ftpClient.listFiles();
                    log.info("[PM Job] 成功進入目錄 {}, 找到 {} 個檔案", config.getFolderpath(), files.length);

                    // 建立本地 Pod 內的暫存資料夾
                    File localDir = new File("/tmp/pm_download");
                    if (!localDir.exists()) {
                        localDir.mkdirs();
                    }

                    // 逐一下載檔案
                    for (FTPFile file : files) {
                        if (file.isFile()) {
                            File downloadFile = new File(localDir, file.getName());
                            try (OutputStream outputStream = new FileOutputStream(downloadFile)) {
                                boolean success = ftpClient.retrieveFile(file.getName(), outputStream);
                                if (success) {
                                    log.info("[PM Job] 檔案下載成功: {}", file.getName());
                                    // 💡 後續可在此處呼叫 TelemetryService 來解析 xml/csv 並存入 KPI DB
                                    if (downloadFile.exists()) {
                                        downloadFile.delete(); 
                                    }
                                }
                            }
                        }
                    }
                } else {
                    log.warn("[PM Job] 無法切換至目標路徑: {}", config.getFolderpath());
                }

            } catch (IOException e) {
                log.error("[PM Job] FTP 檔案下載過程發生異常 (SMO: {}): {}", config.getFtpip(), e.getMessage());
            } finally {
                // 5. 確保資源釋放：無論成功失敗都關閉 FTP 連線 Socket
                try {
                    if (ftpClient.isConnected()) {
                        ftpClient.logout();
                        ftpClient.disconnect();
                    }
                } catch (IOException ex) {
                    log.error("[PM Job] 關閉 FTP 連線時發生異常", ex);
                }
            }
        }
    }
}