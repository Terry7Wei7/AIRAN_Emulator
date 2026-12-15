package com.oran.twin.service;

/**
 * Simulator link adaptation: CQI table 1 (38.214 5.2.2.1-2) and
 * MCS table 1 (38.214 5.1.3.1-1, maximum 64QAM).
 * SINR thresholds and CQI-to-MCS selection are model policies, not 3GPP mandates.
 */
public final class LinkAdaptation {
    private LinkAdaptation() {}

    // Minimum SINR in dB for CQI 1..15. Tune against BLER measurements when available.
    private static final double[] CQI_THRESHOLDS = {-6, -4, -2, 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22};
    // Nearest table-1 MCS efficiency for each CQI; CQI 0 means no usable link.
    private static final int[] CQI_TO_MCS = {-1, 0, 0, 2, 4, 6, 8, 11, 13, 15, 18, 20, 22, 24, 26, 28};
    private static final int[] QM = {2,2,2,2,2,2,2,2,2,2,4,4,4,4,4,4,4,6,6,6,6,6,6,6,6,6,6,6,6};
    private static final int[] RATE = {120,157,193,251,308,379,449,526,602,679,340,378,434,490,553,616,658,438,466,517,567,616,666,719,772,822,873,910,948};

    public record Result(int cqi, Integer mcsIndex, double spectralEfficiency) {}

    public static Result fromSinr(Double sinrDb) {
        if (sinrDb == null || !Double.isFinite(sinrDb)) return new Result(0, null, 0);
        int cqi = 0;
        for (double threshold : CQI_THRESHOLDS) {
            if (sinrDb < threshold) break;
            cqi++;
        }
        if (cqi == 0) return new Result(0, null, 0);
        int mcs = CQI_TO_MCS[cqi];
        double efficiency = QM[mcs] * RATE[mcs] / 1024.0;
        return new Result(cqi, mcs, Math.round(efficiency * 10000.0) / 10000.0);
    }
}
