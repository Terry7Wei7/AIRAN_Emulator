import { assignUeGroup, updateGroupMembers } from './ueGroups';
import { initializeUe, moveUe, resizeUePopulation } from './ueBehavior';
test('members share route, speed, schedule and traffic while another group remains independent', () => {
  const group = { id: 'g1', behavior: { mode: 'route', routeId: 'a', speed: 3.6, startTime: 2, endTime: 20 }, dl_demand: 25, ul_demand: 5 };
  const config = { mode: 'random', speed: 3, areaW: 100, areaH: 60, routes: [{ id: 'a', points: [{ x: 10, y: 10 }, { x: 50, y: 10 }] }] };
  let members = ['UE1', 'UE2'].map(id => assignUeGroup({ id, x: 50, y: 30 }, group));
  members = members.map(ue => moveUe(initializeUe(ue, config), config));
  expect(members.every(ue => ue.x === 11 && ue.y === 10 && ue.dl_demand === 25 && ue.behavior.startTime === 2)).toBe(true);
  const outsider = { id: 'UE3', groupId: 'g2', dl_demand: 2 };
  const updated = updateGroupMembers([...members, outsider], { ...group, dl_demand: 100 });
  expect(updated.slice(0, 2).every(ue => ue.dl_demand === 100)).toBe(true);
  expect(updated[2]).toBe(outsider);
  expect(resizeUePopulation(members, 0, config, { nextId: 0 })).toHaveLength(2);
  expect(assignUeGroup(members[0], null)).toMatchObject({ groupId: null, dl_demand: 25 });
});
