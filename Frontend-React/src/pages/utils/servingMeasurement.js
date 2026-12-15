export function getServingMeasurement(ue) {
  const rows = Array.isArray(ue.cell_measurements) ? ue.cell_measurements : [];
  const measurement = ue.servingRuId != null && ue.servingRuId !== ''
    ? rows.find(row => row.ru_id === ue.servingRuId)
    : rows.find(row => row.serving === true);
  return measurement ? { ...measurement, serving: true, neighbor: false } : null;
}
