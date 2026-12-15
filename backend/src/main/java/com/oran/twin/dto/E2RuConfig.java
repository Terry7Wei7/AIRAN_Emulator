package com.oran.twin.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;

@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class E2RuConfig {

    private String id;

    @JsonProperty("gnb_id")
    private Integer gnbId;

    @JsonProperty("cell_id")
    private Integer cellId;

    private Long nci;

    private Integer pci;

    private String plmn;
}