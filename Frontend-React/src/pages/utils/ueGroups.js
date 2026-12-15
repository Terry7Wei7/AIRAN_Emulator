// Group settings are copied onto members so existing simulation/API pipelines keep
// using the same per-UE behavior, traffic and schedule fields.
export function groupMemberPatch(group) {
  return { groupId: group.id, populationSource: 'manual', behavior: { ...group.behavior },
    dl_demand: group.dl_demand, ul_demand: group.ul_demand, routeKey: null };
}
export function assignUeGroup(ue, group) {
  return group ? { ...ue, ...groupMemberPatch(group) } : { ...ue, groupId: null };
}
export function updateGroupMembers(ues, group) {
  return ues.map(ue => ue.groupId === group.id ? assignUeGroup(ue, group) : ue);
}
