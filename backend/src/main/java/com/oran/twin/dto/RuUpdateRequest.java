package com.oran.twin.dto;

import lombok.Data;

@Data
public class RuUpdateRequest {

    private String ruId;

    private Integer arfcn;
    private Integer pci;
    private String plmn;
    private Double txPowerDbm;
    private Double bandwidthMhz;
    private Integer scsKhz;
    private String tddPattern;
    private String frequency;        // scene.freq 如果需要

    // 方便前端顯示哪些欄位被修改
    public java.util.List<String> getUpdatedFields() {
        java.util.List<String> fields = new java.util.ArrayList<>();
        if (arfcn != null) fields.add("arfcn");
        if (pci != null) fields.add("pci");
        if (plmn != null) fields.add("plmn");
        if (txPowerDbm != null) fields.add("txPowerDbm");
        if (bandwidthMhz != null) fields.add("bandwidthMhz");
        if (scsKhz != null) fields.add("scsKhz");
        if (tddPattern != null) fields.add("tddPattern");
        if (frequency != null) fields.add("frequency");
        return fields;
    }
}