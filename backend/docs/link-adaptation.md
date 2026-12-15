# UE link adaptation

`LinkAdaptation.fromSinr` derives CQI, MCS and spectral efficiency from serving-cell
SINR. `SimulatorService` returns these values; `SimulationStateService` recomputes
them at the persistence boundary so missing or stale frontend fields cannot change
the derived result. No schema migration is needed: fields are stored inside
`simulation_state.simulation_json.ues[]`, and the existing saved-scene synchronization
copies the same enriched UE list to `saved_scenes.ues_json`.

Example runtime UE fields:

```json
{
  "id": "UE1",
  "calculatedSinr": 10,
  "cqi": 9,
  "mcsIndex": 15,
  "spectralEfficiency": 2.4063
}
```

The simulation API uses `mcs_index` and `spectral_efficiency`; the frontend adapter
normalizes these to the runtime camelCase names above. Runtime persistence accepts
both `calculatedSinr` and `calculated_sinr`.

## Model policy

- CQI 1–15 minimum SINR thresholds are -6, -4, -2, 0, 2, 4, 6, 8, 10, 12,
  14, 16, 18, 20, 22 dB, inclusive. These are simulator approximations requiring
  BLER calibration, not thresholds specified by 3GPP.
- CQI uses table 1, and maps to the nearest MCS table-1 efficiency. CQI 1 uses
  the lowest available MCS 0; CQI 2 also uses MCS 0.
- Efficiency is `Qm × (code rate / 1024)`, rounded to four decimals, in bits/s/Hz
  per layer. This model supports up to 64QAM (MCS 28, efficiency 5.5547);
  it does not implement the separate 256QAM table.
- Below the CQI 1 threshold or with missing/non-finite SINR, CQI is 0,
  MCS is null, and efficiency is 0. Invalid values never produce NaN in JSON.
- `UeThroughputService` now uses per-UE spectral efficiency and final PRB allocation
  to estimate delivered DL/UL traffic, capped by each UE demand. Default scheduling
  derives needed PRBs from demand/rate and proportionally compresses them on
  congestion. Radio Control blocks are reserved before automatic allocation.
- Existing stored rows are enriched on the next simulation-state write;
  no automatic backfill or production database change is performed.

Reference: [ETSI TS 138 214 V16.13.0](https://www.etsi.org/deliver/etsi_ts/138200_138299/138214/16.13.00_60/ts_138214v161300p.pdf),
tables 5.2.2.1-2 and 5.1.3.1-1.

Validation: `mvn test -Dtest=LinkAdaptationTest,SimulationStateServiceTest`.
The persistence test mocks repositories and verifies both serialized runtime
data and saved-scene synchronization; it does not connect to a live database.
