package com.oran.twin.controller;

import com.oran.twin.entity.PmFtpConfig;
import com.oran.twin.service.IrmService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/o1/pm")
@RequiredArgsConstructor
public class PmController {

    private final IrmService irmService;

    // 接收 SMO 下發的 FTP 設定
    @PostMapping("/config")
    public PmFtpConfig configureFtp(@RequestBody Map<String, Object> req) {
        return irmService.saveOrUpdateFtpConfig(req);
    }
}