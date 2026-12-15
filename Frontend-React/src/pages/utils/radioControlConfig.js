export const RB_COLORS = ['#0284c7', '#7c3aed', '#059669', '#d97706', '#db2777'];
export function validateRbConfig(config, ues) {
  if (config.gnbId == null || !config.ruId) return "請選擇 gNB 與 Cell。";
  if (![config.ueRatioEdge, config.ueRatioCenter].every(n => Number.isInteger(n) && n >= 0 && n <= 100)
      || config.ueRatioEdge + config.ueRatioCenter === 0) return 'UE 比例須為 0～100，且不可同時為 0。';
  if (!config.blocks.length) return '請新增 RB 區塊。';
  const occupied = new Set(), users = new Set();
  for (const [index, block] of config.blocks.entries()) {
    const prefix = `區塊 ${index + 1}：`;
    if (!Number.isInteger(block.rbStart) || !Number.isInteger(block.rbWidth) || block.rbStart < 0 || block.rbWidth <= 0
        || block.rbStart + block.rbWidth > 273) return prefix + 'Start／Width 必須為整數，範圍須落在 0～272。';
    for (let i = block.rbStart; i < block.rbStart + block.rbWidth; i++) {
      if (occupied.has(i)) return prefix + 'RB 與其他區塊重疊。'; occupied.add(i);
    }
    if (!block.ueIds.length) return prefix + '至少選擇一個 UE。';
    for (const id of block.ueIds) {
      if (users.has(id)) return `${id} 不可重複分配。`; users.add(id);
      if (!ues.some(ue => ue.id === id && ue.active !== false && ue.servingRuId === config.ruId)) return `${id} 已離場或換手，請重新選擇。`;
    }
  }
  return '';
}
