package com.oran.twin.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;

public record ScenarioConfig(
    @NotNull @Min(1) @Max(86400) Integer duration,
    @NotNull @DecimalMin("0") @DecimalMax("500") Double speed,
    @NotNull @Pattern(regexp="random|static|route") String mode,
    @NotNull @DecimalMin("0") @DecimalMax("30") Double a3Offset,
    @NotNull @Min(0) @Max(10000) Integer timeToTrigger,
    @NotNull @DecimalMin("0") @DecimalMax("10000") Double dlDemand,
    @NotNull @DecimalMin("0") @DecimalMax("10000") Double ulDemand,
    @NotNull @Size(min=1,max=100) List<@NotNull @Valid Slot> timeline,
    @NotNull @Size(max=20) List<@NotNull @Valid Route> routes
) {
    public record Slot(@NotNull @Min(0) Integer t, @NotNull @Min(0) @Max(512) Integer count) {}
    public record Point(@NotNull @DecimalMin("0") @DecimalMax("1") Double x,
                        @NotNull @DecimalMin("0") @DecimalMax("1") Double y) {}
    public record Route(@NotBlank @Size(max=80) String name,
                        @NotNull @Size(min=2,max=200) List<@NotNull @Valid Point> points) {}
    @com.fasterxml.jackson.annotation.JsonIgnore
    @AssertTrue(message="時間曲線須從 0 開始、依時間遞增且不超過模擬時間；路線模式須有路線")
    public boolean isConsistent() {
        if (timeline == null || duration == null || routes == null || mode == null) return true;
        int previous = -1;
        for (Slot slot : timeline) {
            if (slot == null || slot.t() == null) return true;
            if (slot.t() <= previous || slot.t() > duration) return false;
            previous = slot.t();
        }
        return !timeline.isEmpty() && timeline.get(0).t() == 0 && (!mode.equals("route") || !routes.isEmpty());
    }
}
