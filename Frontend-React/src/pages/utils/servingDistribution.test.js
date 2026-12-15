import { buildServingDistribution } from './servingDistribution';

test('keeps RU counts within the matching scene and gNB and aligns parent totals', () => {
  const groups = buildServingDistribution([
    { sceneId: 18, gnbId: 510, servingRuId: 'RU1' },
    { sceneId: 18, gnbId: 510, servingRuId: 'RU1' },
    { sceneId: 18, gnbId: 510, servingRuId: 'RU2' },
    { sceneId: 19, gnbId: 510, servingRuId: 'RU1' },
    { sceneId: 18, gnbId: 511, servingRuId: 'RU3' },
  ]);
  expect(groups.map(g => g.value)).toEqual([3, 1, 1]);
  expect(groups[0].rus.map(ru => ru.value)).toEqual([2, 1]);
  for (const g of groups) expect(g.rus.reduce((sum, ru) => sum + ru.value, 0)).toBe(g.value);
});

test('retains unassociated UE and handles empty data', () => {
  expect(buildServingDistribution([])).toEqual([]);
  const [group] = buildServingDistribution([{ sceneId: 18 }]);
  expect(group.value).toBe(1);
  expect(group.rus[0]).toMatchObject({ label: '未連線', value: 1 });
});
