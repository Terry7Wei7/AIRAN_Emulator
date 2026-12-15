# Delivered UE throughput model

UE Runtime KPI reads `dlThroughput` and `ulThroughput` from runtime JSON. These
are now model estimates of delivered traffic, not copies of demand and not
hardware measurements. `UeThroughputService` runs after the cell scheduler and
Radio Control overrides, again before `simulation_state` is stored, and when
Radio Control immediately updates the existing runtime row.

Per-direction estimate in Mbps:

```
capacity = effective_PRBs * 12 * 14 * slots_per_second * SE
           * MIMO_layers * scaling_factor * carriers * (1 - overhead) * TDD_ratio / 1e6
delivered = min(nonnegative_demand, capacity)
```

`slots_per_second = 1000 * SCS_kHz / 15` for the supported normal-CP model.
SINR feeds the existing CQI/MCS/SE model. Path loss and RSRP already influence
SINR in SimulatorService; applying them again as rate multipliers would double
count their effects. Missing/unusable SINR gives zero efficiency/rate.

Demand-based scheduling computes ceil(demand / per-PRB rate) separately for DL
and UL. When automatic UE requirements exceed available PRBs, widths are scaled
proportionally with largest-remainder integer rounding. Satisfied demand does not
consume all cell resources. Radio Control RB start/width values remain intact. When blocks overlap, each PRB is shared equally among UEs occupying that
PRB; two UEs sharing the script's 110-PRB block each receive 55 effective PRBs.
UEs on different RUs do not share resource occupancy.

The script provides no separate UL grants or UL SINR. Controlled UEs use its
common block for both DL and UL; automatically scheduled UEs receive separate
DL and UL blocks based on each direction's demand/rate. UL still uses DL SINR/SE
with its own MIMO layers, TDD share and overhead. This is a model approximation.

Reservations are marked before allocating automatic UEs. Their union is subtracted
only once, even if multiple controlled UEs share one block; reservations remain if
those UEs are absent. Each automatic UE gets one contiguous block. Fragmentation
can reduce its allocation below the proportional target, leaving a smaller gap
unused. No QoS priority or PF state is implemented. Demand zero or unusable link
rate results in zero automatically allocated PRBs.

Overhead: FR1 DL 14%, UL 8%; FR2 DL 18%, UL 10%. Special-slot DL/UL shares retain
the simulator's existing 0.7428/0.2572 assumptions. MCS table 1 supports up to
64QAM. The formula adapts the resource/layer/overhead factors from
[TS 38.306](https://www.etsi.org/deliver/etsi_ts/138300_138399/138306/17.14.00_60/ts_138306v171400p.pdf)
to allocated resources and the model's SINR-derived SE; it is not a BLER-calibrated
link-level throughput prediction.

Existing rows update on the next successful simulation tick after deploying the
new backend. Demand and final RB fields are preserved in stored JSON.

Runtime/API fields retain DL `rbStart`/`rbWidth`, and add `rbStartUl`/`rbWidthUl`,
`requiredPrbsDl`/`requiredPrbsUl`, `rbControlled`, and `rbCongested` (snake_case in
the simulation API). The server clears client control flags and derives reservations
from persisted successful Radio Control policy before every scheduling operation.
