package com.oran.twin.service;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class LinkAdaptationTest {
    @Test void handlesOutOfRangeAndMissingSinr() {
        for (Double sinr : new Double[]{null, Double.NaN, Double.POSITIVE_INFINITY, -20.0}) {
            var result = LinkAdaptation.fromSinr(sinr);
            assertEquals(0, result.cqi());
            assertNull(result.mcsIndex());
            assertEquals(0, result.spectralEfficiency());
        }
    }

    @Test void thresholdsAreInclusiveAndEfficiencyComesFromSelectedMcs() {
        assertEquals(0, LinkAdaptation.fromSinr(-6.0001).cqi());
        assertEquals(1, LinkAdaptation.fromSinr(-6.0).cqi());
        var result = LinkAdaptation.fromSinr(10.0);
        assertEquals(9, result.cqi());
        assertEquals(15, result.mcsIndex());
        assertEquals(2.4063, result.spectralEfficiency());
        var highest = LinkAdaptation.fromSinr(100.0);
        assertEquals(15, highest.cqi());
        assertEquals(28, highest.mcsIndex());
        assertEquals(5.5547, highest.spectralEfficiency());
    }

    @Test void increasingSinrDoesNotDecreaseLinkQuality() {
        double previous = 0;
        for (double sinr = -20; sinr <= 30; sinr += 0.1) {
            double efficiency = LinkAdaptation.fromSinr(sinr).spectralEfficiency();
            assertTrue(efficiency >= previous);
            previous = efficiency;
        }
    }
}
