export function getUeSpeed(ue, defaultSpeed = 3) {
  const speed = ue.speed;
  return typeof speed === 'number' && Number.isFinite(speed) && speed >= 0
    ? speed
    : defaultSpeed;
}

// Apply the latest user edits after an asynchronous KPI response returns.
export function applySpeedOverrides(ues, overrides) {
  return ues.map((ue) => overrides.has(ue.id) ? { ...ue, speed: overrides.get(ue.id) } : ue);
}

// Automatically preserve old speeds without turning generated moving UEs into fixed UEs.
// Explicit edits already in overrides (including zero) remain valid in the current mode.
export function seedUeSpeedOverrides(ues, overrides, movementMode) {
  ues.forEach(ue => {
    if (Number.isFinite(ue.speed) && (movementMode === 'static' ? ue.speed >= 0 : ue.speed > 0)
        && !overrides.has(ue.id)) overrides.set(ue.id, ue.speed);
  });
}
