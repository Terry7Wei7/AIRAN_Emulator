package com.oran.twin.service;

import com.oran.twin.dto.RuUpdateRequest;
import com.oran.twin.dto.Topology;
import com.oran.twin.dto.Topology.RadioUnitDTO;
import com.oran.twin.repository.SavedSceneRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;

@Service
public class TopologyService {

    private final SavedSceneRepository savedSceneRepository;

    // 目前記憶體中的 Topology（可根據需求改成從資料庫讀取）
    private Topology currentTopology;

    public TopologyService(SavedSceneRepository savedSceneRepository) {
        this.savedSceneRepository = savedSceneRepository;
    }

    public void setCurrentTopology(Topology topology) {
        this.currentTopology = topology;
    }

    public Topology getCurrentTopology() {
        return currentTopology;
    }

    /**
     * xApp 呼叫更新 RU 參數
     */
    public boolean updateRuParameters(RuUpdateRequest request) {
        if (currentTopology == null || currentTopology.getRuList() == null) {
            System.out.println("❌ Topology 尚未初始化");
            return false;
        }

        List<RadioUnitDTO> ruList = currentTopology.getRuList();

        for (RadioUnitDTO ru : ruList) {
            if (ru.getRuId().equals(request.getRuId())) {
                
                // 更新各欄位（只更新有傳值的欄位）
                if (request.getArfcn() != null) {
                    ru.setArfcn(request.getArfcn());
                }
                if (request.getPci() != null) {
                    ru.setPci(request.getPci());
                }
                if (request.getPlmn() != null) {
                    ru.setPlmn(request.getPlmn());
                }
                if (request.getTxPowerDbm() != null) {
                    ru.setTxPowerDbm(request.getTxPowerDbm());
                }
                if (request.getBandwidthMhz() != null) {
                    ru.setBandwidthMhz(request.getBandwidthMhz());
                }
                if (request.getScsKhz() != null) {
                    ru.setScsKhz(request.getScsKhz());
                }
                if (request.getTddPattern() != null) {
                    ru.setTddPattern(request.getTddPattern());
                }

                // 如果有更新 frequency（屬於 scene）
                if (request.getFrequency() != null && currentTopology.getMeta() != null 
                    && currentTopology.getMeta().getCarrier() != null) {
                    currentTopology.getMeta().getCarrier().setFrequency(request.getFrequency());
                }

                System.out.println("✅ RU 更新成功: " + ru.getRuId());
                return true;
            }
        }

        System.out.println("❌ 找不到 RU: " + request.getRuId());
        return false;
    }

    /**
     * 根據 RU ID 取得單一 RU 資訊
     */
    public RadioUnitDTO getRuById(String ruId) {
        if (currentTopology == null || currentTopology.getRuList() == null) {
            return null;
        }

        return currentTopology.getRuList().stream()
                .filter(ru -> ru.getRuId().equals(ruId))
                .findFirst()
                .orElse(null);
    }

    /**
     * 取得所有 RU 清單
     */
    public List<RadioUnitDTO> getAllRus() {
        if (currentTopology == null) {
            return List.of();
        }
        return currentTopology.getRuList();
    }
}