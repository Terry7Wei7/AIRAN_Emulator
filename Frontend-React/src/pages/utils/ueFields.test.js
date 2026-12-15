import { stripUeService } from './ueFields';

test('removes legacy service fields while preserving UE metrics and the original object', () => {
  const ue = { id: 'UE1', service_type: 'eMBB', serviceType: 'eMBB', speed: 30, cqi: 9, dlThroughput: 100 };
  expect(stripUeService(ue)).toEqual({ id: 'UE1', speed: 30, cqi: 9, dlThroughput: 100 });
  expect(ue.service_type).toBe('eMBB');
});
