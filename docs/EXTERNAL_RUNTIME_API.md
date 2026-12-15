# External runtime snapshot updates

Added 2026-11-24. The simulation writer and external snapshot editor are separate.

## Why the old PUT returns 409

`PUT /api/simulation-state/{sceneId}/ticks` advances the PM simulation. It requires an
active matching `data.pm_run_id` and sequential ticks starting at zero. A duplicate
tick replays its recorded result rather than applying new values. Stopped or
superseded runs reject writes with 409. Those rules remain unchanged.

The controller now includes the reason in a `message` field for status exceptions.

## External endpoint

```text
PUT /api/simulation-state/18/external
Content-Type: application/json
```

Accepts the runtime object directly (`scene`, `rus`, `ues`, `pm`, etc.), or the same
object wrapped as `{"data": {...}}`. An outer tick is not required and is not used
to advance simulation time. Do not JSON-encode the data object as a string.

Example: update one existing UE's current throughput and RB snapshot:

```json
{
  "ues": [
    {
      "id": "UE1",
      "rbStart": 0,
      "rbWidth": 100,
      "rbStartUl": 0,
      "rbWidthUl": 100,
      "dlThroughput": 50.0,
      "ulThroughput": 5.0
    }
  ]
}
```

Example: edit the current RU KPI displayed under pm.cells:

```json
{"pm":{"cells":{"RU1":{"dl":500,"metrics":{"AIRAN.CellThpDlKbps":500000}}}}}
```

Read latest data from `GET /api/simulation-runtime/18`. The PUT response uses the
existing SimulationState representation: sceneId, unchanged tick, updatedAt and
simulationJson (a JSON string). Inspect that returned snapshot to verify values.

## Semantics

* The scene and runtime snapshot must already exist; otherwise 404. STOPPED runs
  can be edited without starting or resetting a simulation or triggering Agent deployment.
* `ues` and `rus` are merged by their existing string `id`. Omitted rows survive.
  Empty arrays do not delete rows. Unknown IDs, duplicate IDs or malformed rows
  return 400. Use topology/scene management to add or delete objects.
* Object fields merge recursively; scalars and other arrays replace the field.
  For example cell_measurements must include the complete desired array.
* Server-owned `pm_run_id`, outer/root tick, pm.runId, pm.tick, pm.events and
  radio_control_reservations are not overwritten by submitted copies.
* The current PM run status, lastTick, context, procedure events and stored PM
  samples are never changed. No PM lifecycle or throughput recalculation runs.
* UE snapshot edits also synchronize the complete merged UE list to
  saved_scenes.ues_json. Other scene topology settings are only changed in the
  runtime snapshot, not automatically copied to saved scene configuration.
* RB start/width must be integers within the serving cell's configured capacity;
  throughput and demand must be finite nonnegative numbers. Invalid patches are
  rejected without saving partially updated state.
* The endpoint uses the same scene transaction lock as simulation writes. It
  atomically updates the latest snapshot; a later simulation tick may overwrite
  externally edited values. It is not a persistent scheduler control policy.
* Persistent RB control still uses the existing Radio Control/reservation flow.
* The caller owns consistency between UE values, cell_measurements, CQI/MCS and
  pm.cells/summary. They are not silently recalculated from one edited field.
* Changes appear in the latest-state API/UI on refresh. They do not rewrite PM
  history or already-generated XML. With journal-backed PM, external snapshot KPI
  edits do not become historical PM samples. To ingest measured PM, a separate
  event/sample ingestion contract would be needed.

The response snapshot includes external_update with mode=snapshot and a timestamp.
Concurrent external callers should fetch fresh snapshots and send small patches
rather than repeatedly sending stale full snapshots.

## Enabling the change

The API requires restarting the backend with the updated classes/JAR. The running
backend has not been restarted by this change. An old backend returns 404 for the
new route. The bundled simulation frontend now writes `/ticks`. The original unsuffixed PUT
now accepts persistent IM RB controls; see IM_RB_CONTROL.md.

Tests cover raw/wrapped bodies, full runtime objects, stopped-run persistence,
partial UE/RU KPI merging, RB bounds, unchanged execution identity and PM history,
and the original endpoint's 409 behavior.
