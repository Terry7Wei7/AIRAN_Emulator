package com.oran.twin.service;

import com.oran.twin.dto.DeployRequest;
import com.oran.twin.entity.StrategyRecord;
import com.oran.twin.repository.StrategyRecordRepository;
import com.oran.twin.repository.TelemetrySnapshotRepository;
import com.oran.twin.websocket.WsPublisher;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class StrategyServiceTest {
    @Test void persistsRealSuccessAndFailureRatherThanDemoMetrics() throws Exception {
        var records = mock(StrategyRecordRepository.class);
        var ssh = mock(RadioControlSshService.class);
        var policyService = mock(RadioRbPolicyService.class);
        var policy = new com.fasterxml.jackson.databind.ObjectMapper().readTree("{\"rules\":[{\"ruId\":\"RU1\",\"ueId\":\"UE1\"},{\"ruId\":\"RU1\",\"ueId\":\"UE1\"},{\"ruId\":\"RU1\",\"ueId\":\"UE3\"}]}");
        when(policyService.preparePayload(any(), any())).thenReturn(policy);
        var configService = mock(RadioControlConfigService.class);
        when(configService.build(any(), any())).thenReturn(new com.fasterxml.jackson.databind.ObjectMapper().readTree("{\"ran_name\":\"gnb_999_066_0001fe\"}"));
        var service = new StrategyService(records, mock(TelemetrySnapshotRepository.class), mock(WsPublisher.class), ssh, policyService, configService, mock(ImComparisonService.class));
        when(records.save(any())).thenAnswer(call -> {
            StrategyRecord record = call.getArgument(0);
            record.setId(1L);
            assertNull(record.getAfterPrbPct());
            return record;
        });
        var req = new DeployRequest();
        req.setStrategyKey("radio-control");
        when(ssh.execute(anyString())).thenReturn("10.100.95.110:9080\nsend_ctrl - OK");
        var success = service.deploy(req);
        assertEquals("DEPLOYED", success.getStatus());
        assertEquals(java.util.List.of(java.util.Map.of("ruId", "RU1", "ueId", "UE1"),
                java.util.Map.of("ruId", "RU1", "ueId", "UE3")), success.getAffectedUes());
        verify(policyService).activateTarget(any(), eq(policy));
        when(ssh.execute(anyString())).thenThrow(new IllegalStateException("sudo failed"));
        when(ssh.redact("sudo failed")).thenReturn("sudo failed");
        var failure = service.deploy(req);
        assertEquals("FAILED", failure.getStatus());
        assertTrue(failure.getAffectedUes().isEmpty());
        verify(ssh, times(2)).execute(anyString());
        verify(policyService, times(1)).activateTarget(any(), eq(policy));
    }

    @Test void unimplementedAndScheduledRequestsNeverExecuteRemoteCommands() {
        var ssh = mock(RadioControlSshService.class);
        var service = new StrategyService(mock(StrategyRecordRepository.class), mock(TelemetrySnapshotRepository.class), mock(WsPublisher.class), ssh, mock(RadioRbPolicyService.class), mock(RadioControlConfigService.class), mock(ImComparisonService.class));
        var req = new DeployRequest();
        req.setStrategyKey("interference-management");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> service.deploy(req));
        req.setStrategyKey("radio-control"); req.setScheduledAt("2026-10-14T04:00:00Z");
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () -> service.deploy(req));
        verifyNoInteractions(ssh);
    }
    @Test void imStartStopUseSshWithoutRadioConfigurationAndReportFailure() throws Exception {
        var records=mock(StrategyRecordRepository.class);
        when(records.save(any())).thenAnswer(call -> { StrategyRecord r=call.getArgument(0);r.setId(9L);return r; });
        var ssh=mock(RadioControlSshService.class);
        var policy=mock(RadioRbPolicyService.class);var config=mock(RadioControlConfigService.class);
        var service=new StrategyService(records,mock(TelemetrySnapshotRepository.class),mock(WsPublisher.class),ssh,policy,config,mock(ImComparisonService.class));
        var req=new DeployRequest();req.setStrategyKey("interference-management");req.setSceneId(18L);
        for(String action:java.util.List.of("enable","disable")) {
            req.setAction(action);when(ssh.executeIm(action)).thenReturn("script completed");
            assertEquals("DEPLOYED",service.deploy(req).getStatus());verify(ssh).executeIm(action);
        }
        when(ssh.executeIm("disable")).thenThrow(new IllegalStateException("exit=1"));
        when(ssh.redact("exit=1")).thenReturn("exit=1");
        assertEquals("FAILED",service.deploy(req).getStatus());
        doReturn("retry completed").when(ssh).executeIm("disable");
        assertEquals("DEPLOYED",service.deploy(req).getStatus());
        verifyNoInteractions(policy,config);
        req.setAction("enable; injected");
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.deploy(req));
    }
    @Test void imFreezesBeforeSshAndActivatesOnlyOnSuccessAndStopNeedsNoScene() throws Exception {
        var records=mock(StrategyRecordRepository.class);
        when(records.save(any())).thenAnswer(call->{StrategyRecord record=call.getArgument(0);record.setId(12L);return record;});
        var ssh=mock(RadioControlSshService.class);var comparison=mock(ImComparisonService.class);
        when(comparison.prepare(18L)).thenReturn("capture");when(comparison.activate("capture",12L)).thenReturn(true);
        when(ssh.executeIm(anyString())).thenReturn("OK");when(comparison.captureStops()).thenReturn(java.util.Map.of("capture",42));
        var service=new StrategyService(records,mock(TelemetrySnapshotRepository.class),mock(WsPublisher.class),ssh,mock(RadioRbPolicyService.class),mock(RadioControlConfigService.class),comparison);
        var request=new DeployRequest();request.setStrategyKey("interference-management");request.setAction("enable");
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.deploy(request));verifyNoInteractions(ssh,comparison);
        request.setSceneId(18L);assertEquals("DEPLOYED",service.deploy(request).getStatus());
        var order=inOrder(comparison,ssh);order.verify(comparison).prepare(18L);order.verify(ssh).executeIm("enable");order.verify(comparison).activate("capture",12L);
        request.setSceneId(null);request.setAction("disable");assertEquals("DEPLOYED",service.deploy(request).getStatus());
        order.verify(comparison).captureStops();order.verify(ssh).executeIm("disable");order.verify(comparison).closeAll(java.util.Map.of("capture",42));
        request.setSceneId(18L);request.setAction("enable");when(ssh.executeIm("enable")).thenThrow(new IllegalStateException("remote failed"));when(ssh.redact("remote failed")).thenReturn("remote failed");
        assertEquals("FAILED",service.deploy(request).getStatus());verify(comparison).failed("capture");verify(comparison,times(1)).activate("capture",12L);
    }
}
