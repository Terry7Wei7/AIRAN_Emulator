export function uesInBox(ues, start, end) {
  const minX = Math.min(start.x, end.x), maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y), maxY = Math.max(start.y, end.y);
  return ues.filter(ue => Number.isFinite(ue.x) && Number.isFinite(ue.y)
    && ue.x >= minX && ue.x <= maxX && ue.y >= minY && ue.y <= maxY).map(ue => ue.id);
}
export function batchDemandTargets(ues, selectedIds) {
  const chosen = new Set(selectedIds);
  const groups = new Set(ues.filter(ue => chosen.has(ue.id) && ue.groupId).map(ue => ue.groupId));
  return ues.filter(ue => chosen.has(ue.id) || (ue.groupId && groups.has(ue.groupId))).map(ue => ue.id);
}
export function trafficLabel(dl, ul) {
  return Number(dl) === 2 && Number(ul) === 1 ? '文字訊息'
    : Number(dl) === 25 && Number(ul) === 5 ? '視訊通話'
    : Number(dl) === 100 && Number(ul) === 20 ? '串流影片' : '自訂流量';
}
