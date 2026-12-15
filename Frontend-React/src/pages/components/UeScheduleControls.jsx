import { useState } from 'react';
import { validUeSchedule } from '../utils/ueSchedule';
import { COLORS } from '../constants';
export default function UeScheduleControls({ ue, onBehavior }) {
  const [error, setError] = useState('');
  const behavior = ue.behavior || {};
  const update = patch => {
    if (!validUeSchedule({ ...behavior, ...patch })) { setError('時間需為非負整數，且結束時間必須大於啟用時間。'); return; }
    setError(''); onBehavior(patch);
  };
  return <details style={{ border: `1px solid ${COLORS.border}`, borderRadius: 5, padding: 8 }}>
    <summary>出現時間 · {behavior.startTime ?? 0} 秒 ～ {behavior.endTime ?? '模擬結束'}</summary>
    <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
      <label>啟用時間 (秒／tick)<input aria-label={`${ue.id} 啟用時間`} type="number" min="0" step="1"
        value={behavior.startTime ?? 0} onChange={event => update({ startTime: event.target.valueAsNumber })} style={{ width: '100%', boxSizing: 'border-box' }} /></label>
      <label>結束時間 (秒／tick)<input aria-label={`${ue.id} 結束時間`} type="number" min={(behavior.startTime ?? 0) + 1} step="1"
        value={behavior.endTime ?? ''} placeholder="留空＝模擬結束"
        onChange={event => update({ endTime: event.target.value === '' ? null : event.target.valueAsNumber })} style={{ width: '100%', boxSizing: 'border-box' }} /></label>
      <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)' }}>啟用 ≤ tick &lt; 結束。出現時由路線起點出發；等待及離場時不占用資源。</div>
      {error && <div role="alert" style={{ color: '#dc2626' }}>{error}</div>}
    </div>
  </details>;
}
