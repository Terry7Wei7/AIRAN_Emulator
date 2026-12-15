// Match SceneService: 22-bit gNB ID + 14-bit cell local ID.
export function withRuIdentity(ru) {
  const match = /^RU(\d+)$/.exec(String(ru.id ?? ''));
  const gnbId = ru.gnb_id == null || ru.gnb_id === '' ? NaN : Number(ru.gnb_id);
  const cellId = match ? Number(match[1]) : NaN;
  if (!Number.isInteger(gnbId) || gnbId < 0 || gnbId >= 2 ** 22
      || !Number.isInteger(cellId) || cellId < 0 || cellId >= 2 ** 14) return ru;
  // Avoid JS bitwise operations: NCI is 36 bits.
  return { ...ru, cell_id: cellId, nci: gnbId * 2 ** 14 + cellId };
}
