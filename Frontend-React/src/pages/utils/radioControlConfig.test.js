import { validateRbConfig } from './radioControlConfig';
const ues = ['UE1', 'UE2', 'UE3'].map(id => ({ id, servingRuId: 'RU1', active: true }));
const config = { gnbId: 510, ruId: 'RU1', ueRatioEdge: 6, ueRatioCenter: 2,
  blocks: [{ rbStart: 0, rbWidth: 110, interfered: 0, ueIds: ['UE1', 'UE2'] },
    { rbStart: 110, rbWidth: 97, interfered: 1, ueIds: ['UE3'] }] };
test('accepts shared users in one block and adjacent blocks', () => expect(validateRbConfig(config, ues)).toBe(''));
test('rejects overlap, overflow, duplicate or handed-over UE', () => {
  expect(validateRbConfig({ ...config, blocks: [config.blocks[0], { ...config.blocks[1], rbStart: 100 }] }, ues)).toMatch(/重疊/);
  expect(validateRbConfig({ ...config, blocks: [{ ...config.blocks[0], rbWidth: 274 }] }, ues)).toMatch(/0～272/);
  expect(validateRbConfig({ ...config, blocks: [config.blocks[0], { ...config.blocks[1], ueIds: ['UE1'] }] }, ues)).toMatch(/重複/);
  expect(validateRbConfig(config, ues.map(ue => ({ ...ue, servingRuId: 'RU2' })))).toMatch(/換手/);
});
