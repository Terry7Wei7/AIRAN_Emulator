package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.Topology;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class RadioFrequencyTest {
    @Test void derivesArfcnFromMHzAndGhz() {
        assertEquals(723333, RadioFrequency.toArfcn(RadioFrequency.parseMhz("4850 MHz")));
        assertEquals(723333, RadioFrequency.toArfcn(RadioFrequency.parseMhz("4.85 GHz")));
        assertEquals(620000, RadioFrequency.toArfcn(3300));
        assertEquals(400000, RadioFrequency.toArfcn(2000));
        assertEquals(2016667, RadioFrequency.toArfcn(24250.08));
        assertThrows(IllegalArgumentException.class, () -> RadioFrequency.toArfcn(Double.NaN));
    }

    @Test void acceptsOldUppercaseFrequencyAndReturnsCanonicalField() throws Exception {
        var mapper = new ObjectMapper();
        var ru = mapper.readValue("{\"ru_id\":\"RU1\",\"Frequency\":\"4850 MHz\",\"plmn\":\"99966\"}", Topology.RadioUnitDTO.class);
        assertEquals("4850 MHz", ru.getFrequency());
        var json = mapper.valueToTree(ru);
        assertEquals("4850 MHz", json.get("frequency").asText());
        assertEquals("99966", json.get("plmn").asText());
        assertFalse(json.has("Frequency"));
    }
}
