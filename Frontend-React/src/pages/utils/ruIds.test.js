import { getMaxRuIndex } from './ruIds';

test('continues after saved RU1 and RU2', () => {
  expect(getMaxRuIndex([{ id: 'RU1' }, { id: 'RU2' }]) + 1).toBe(3);
});

test('uses the highest index rather than list length or order', () => {
  expect(getMaxRuIndex([{ id: 'RU10' }, { id: 'RU1' }, { id: 'RU3' }]) + 1).toBe(11);
});

test('a new empty scene starts at RU1 and invalid IDs do not affect numbering', () => {
  expect(getMaxRuIndex([]) + 1).toBe(1);
  expect(getMaxRuIndex([{ id: 'gnb110-RU2' }, {}, { id: 'RU2' }]) + 1).toBe(3);
});
