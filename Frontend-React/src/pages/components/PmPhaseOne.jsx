import React from 'react';
import NumberField from './NumberField';
import { DEFAULT_PM_PHASE_TWO, PmPhaseTwoSettings, PmPhaseTwoStats } from './PmPhaseTwo';

export const DEFAULT_PM_CONFIG = { ...DEFAULT_PM_PHASE_TWO, rrcFailurePct: 0, drbFailurePct: 0, hoFailurePct: 0, retrySeconds: 3, seed: 1 };
export function PmPhaseOne({ config, onChange, running, result }) {
  const settings = { ...DEFAULT_PM_CONFIG, ...config };
  return <section style={{ margin: '16px 0', fontSize: 'var(--type-detail)' }}>
    <details open>
      <summary style={{ fontWeight: 'bold' }}>PM／故障情境</summary>
      <p>以程序事件模擬接入與換手；設定於下一次開始模擬生效，並隨場景儲存。</p>
      {[
        ['rrcFailurePct', 'RRC 建立失敗率', 0, 100, '%'],
        ['drbFailurePct', 'DRB 建立失敗率', 0, 100, '%'],
        ['hoFailurePct', '換手失敗率', 0, 100, '%'],
        ['retrySeconds', '失敗重試間隔', 1, 300, '秒'],
        ['seed', 'PM 隨機種子', 0, 2147483647, ''],
      ].map(([key, label, min, max, unit]) => <label key={key} style={{ display: 'block', margin: '8px 0' }}>
        {label} <NumberField aria-label={label} min={min} max={max} step={key.endsWith('Pct') ? 0.1 : 1}
          integer={!key.endsWith('Pct')} disabled={running} value={settings[key]} style={{ width: 74 }}
          onChange={value => onChange({ ...settings, [key]: value })} /> {unit}
      </label>)}
      <PmPhaseTwoSettings settings={settings} onChange={onChange} running={running} />
      <p>失敗率按每次程序嘗試抽樣。固定種子可重現結果；無嘗試時成功率為 100%，並標示無嘗試。</p>
    </details>
    {result && <div aria-label="PM 執行統計">
      <p>Run：{result.runId} · tick {result.tick}</p>
      {Object.entries(result.summary || {}).map(([id, m]) => <div key={id} style={{ border: '1px solid #cbd5e1', padding: 8, marginBottom: 8 }}>
        <strong>{id}</strong>
        {[
          ['RRC', 'RRC.ConnEstabAtt.sum', 'RRC.ConnEstabSucc.sum', 'Accessibility'],
          ['DRB', 'DRB.EstabAtt.sum', 'DRB.EstabSucc.sum', 'DrbSetupSuccessRate'],
          ['同 gNB 換手', 'MM.HoExeIntraReq', 'MM.HoExeIntraSucc', 'Mobility'],
        ].map(([label, att, succ, rate]) => <div key={label}>{label}：{m[succ] || 0}/{m[att] || 0} · {Number(m[rate] || 0).toFixed(1)}%{!m[att] && '（無嘗試）'}</div>)}
        <div>Cell Availability：{Number(m.CellAvailability || 0).toFixed(1)}%</div>
        <div>目前 DL／UL：{Number(m['AIRAN.CellThpDlKbps'] || 0).toFixed(1)}／{Number(m['AIRAN.CellThpUlKbps'] || 0).toFixed(1)} kbps</div>
        <PmPhaseTwoStats metrics={m} />
        <div>目前 DL／UL PRB：{Number(m['RRU.PrbTotDl'] || 0).toFixed(1)}／{Number(m['RRU.PrbTotUl'] || 0).toFixed(1)}%</div>
      </div>)}
    </div>}
  </section>;
}
