const COLORS = ['#0284c7', '#7c3aed', '#059669', '#d97706', '#dc2626', '#be185d'];
export function routeColor(id) {
  if (id && typeof id === 'object') return id.color || routeColor(id.id);
  const hash = Array.from(String(id)).reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
  return COLORS[hash % COLORS.length];
}
export function routeUsers(routeId, ues, defaultId, globalMode) {
  return ues.filter(ue => ue.behavior?.mode === 'route' ? ue.behavior.routeId === routeId
    : (!ue.behavior?.mode || ue.behavior.mode === 'inherit') && globalMode === 'route' && defaultId === routeId);
}

export function nextRouteColor(routes) {
  const used = new Set(routes.map(routeColor));
  return COLORS.find(color => !used.has(color)) || COLORS[routes.length % COLORS.length];
}
