import { withRuIdentity } from './ruIdentity';

test('restores missing cell ID/NCI and retains frequency and PLMN', () => {
  expect(withRuIdentity({ id: 'RU1', gnb_id: 140, frequency: '4850 MHz', plmn: '99966' }))
    .toMatchObject({ cell_id: 1, nci: 2293761, frequency: '4850 MHz', plmn: '99966' });
  expect(withRuIdentity({ id: 'RU2', gnb_id: 140 }).nci).toBe(2293762);
});

test('updates identity for a changed gNB without overflowing 32 bits', () => {
  expect(withRuIdentity({ id: 'RU1', gnb_id: 4194303, nci: 1 }).nci).toBe(68719460353);
  expect(withRuIdentity({ id: 'RU1' })).not.toHaveProperty('nci');
});
