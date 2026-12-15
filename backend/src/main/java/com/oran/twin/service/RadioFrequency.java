package com.oran.twin.service;

/** NR global frequency raster, TS 38.104 table 5.4.2.1-1. */
public final class RadioFrequency {
    private RadioFrequency() {}

    public static double parseMhz(String frequency) {
        if (frequency == null) throw new IllegalArgumentException("Missing frequency");
        var match = java.util.regex.Pattern.compile("^([0-9]+(?:\\.[0-9]+)?)\\s*(MHz|GHz)$", java.util.regex.Pattern.CASE_INSENSITIVE)
                .matcher(frequency.trim());
        if (!match.matches()) throw new IllegalArgumentException("Frequency must include MHz or GHz: " + frequency);
        return Double.parseDouble(match.group(1)) * (match.group(2).equalsIgnoreCase("GHz") ? 1000 : 1);
    }

    public static int toArfcn(double mhz) {
        if (!Double.isFinite(mhz) || mhz <= 0 || mhz > 100000) {
            throw new IllegalArgumentException("Invalid frequency MHz: " + mhz);
        }
        if (mhz < 3000) return Math.min(599999, (int) Math.round(mhz / 0.005));
        if (mhz < 24250) return Math.min(2016666, 600000 + (int) Math.round((mhz - 3000) / 0.015));
        return Math.max(2016667, 2016667 + (int) Math.round((mhz - 24250.08) / 0.06));
    }
}
