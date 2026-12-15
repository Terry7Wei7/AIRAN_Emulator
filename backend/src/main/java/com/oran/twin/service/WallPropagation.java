package com.oran.twin.service;

import com.oran.twin.dto.Topology.WallDTO;
import java.util.ArrayList;
import java.util.List;

/** 2D thin-wall approximation; material loss is summed for distinct crossings. */
public final class WallPropagation {
    public static final double LOSS_PER_WALL_DB = 10.0;
    private static final double EPS = 1e-9;
    private WallPropagation() {}
    public record Result(int count, double lossDb) {}
    private record Crossing(double t, double loss) {}
    public static double materialLossDb(String material) {
        if ("concrete".equals(material)) return 30.0;
        if ("calcium_silicate".equals(material)) return 9.0;
        return LOSS_PER_WALL_DB; // Preserve existing maps without a material tag.
    }

    public static Result calculate(double rx, double ry, double ux, double uy, List<WallDTO> walls) {
        List<Crossing> crossings = new ArrayList<>();
        double dx = ux - rx, dy = uy - ry;
        if (walls == null || Math.hypot(dx, dy) < EPS) return new Result(0, 0);
        for (WallDTO wall : walls) {
            if (wall == null || !valid(wall.getX1M(), wall.getY1M(), wall.getX2M(), wall.getY2M())) continue;
            double wx = wall.getX2M() - wall.getX1M(), wy = wall.getY2M() - wall.getY1M();
            double denominator = cross(dx, dy, wx, wy);
            if (Math.abs(denominator) < EPS) continue; // Parallel, collinear or zero-length wall.
            double ax = wall.getX1M() - rx, ay = wall.getY1M() - ry;
            double t = cross(ax, ay, wx, wy) / denominator;
            double u = cross(ax, ay, dx, dy) / denominator;
            // Do not count touching the transmitter/receiver itself as penetrating a wall.
            if (t <= EPS || t >= 1 - EPS || u < -EPS || u > 1 + EPS) continue;
            // Joined segments and duplicate walls at the same crossing count once.
            double loss = materialLossDb(wall.getMaterial());
            int existingIndex = -1;
            for (int i = 0; i < crossings.size(); i++) if (Math.abs(crossings.get(i).t() - t) < EPS) { existingIndex = i; break; }
            if (existingIndex < 0) crossings.add(new Crossing(t, loss));
            else crossings.set(existingIndex, new Crossing(t, Math.max(crossings.get(existingIndex).loss(), loss)));
        }
        return new Result(crossings.size(), crossings.stream().mapToDouble(Crossing::loss).sum());
    }
    private static double cross(double ax, double ay, double bx, double by) { return ax * by - ay * bx; }
    private static boolean valid(Double... values) {
        for (Double value : values) if (value == null || !Double.isFinite(value)) return false;
        return true;
    }
}
