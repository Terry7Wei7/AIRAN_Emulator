import { isManualUe } from './ueBehavior';
export const ACTIVITY_LABELS = { waiting: '等待出現', active: '啟用中', departed: '已離場' };
export function validUeSchedule(behavior = {}) {
  const start = behavior.startTime ?? 0, end = behavior.endTime;
  return Number.isInteger(start) && start >= 0 && (end === null || end === undefined || (Number.isInteger(end) && end > start));
}
export function ueActivityAt(ue, tick, duration = Infinity) {
  if (!isManualUe(ue)) return 'active';
  const start = ue.behavior?.startTime ?? 0;
  const end = ue.behavior?.endTime ?? duration;
  return tick < start ? 'waiting' : tick >= end ? 'departed' : 'active';
}
export function inactiveUe(ue, status) {
  return { ...ue, active: false, activityStatus: status, servingRuId: null, cell_measurements: [],
    calculatedRsrp: null, calculatedSinr: null, cqi: 0, mcsIndex: null, spectralEfficiency: 0,
    dlThroughput: 0, ulThroughput: 0, rbStart: 0, rbWidth: 0, rbStartUl: 0, rbWidthUl: 0,
    rbUtilDl: 0, rbUtilUl: 0, rbControlled: false, requiredPrbsDl: 0, requiredPrbsUl: 0,
    handoverTriggered: false, handoverFromRuId: null, handoverTargetRuId: null, handoverRsrpDiffDb: null };
}
