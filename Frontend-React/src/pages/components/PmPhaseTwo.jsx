import React from 'react';
import NumberField from './NumberField';

export const DEFAULT_PM_PHASE_TWO = {
  dlPacketLossPct: 0, ulPacketLossPct: 0, packetBytes: 1500, queueCapacityPackets: 1024,
  queueMaxDelayMs: 1000, baseLatencyMs: 5, reestabFailurePct: 0, rlfPctPerMinute: 0,
  rlfSinrThresholdDb: -10, rlfTimeoutSeconds: 2, contextRetentionSeconds: 30,
  reestabMaxAttempts: 3, reestabWindowSeconds: 30,
};
export function PmPhaseTwoSettings({ settings, onChange, running }) {
  return <details style={{ marginTop: 12 }}>
    <summary>延遲、丟包與 RRC 重建</summary>
    <p>FIFO 封包佇列以 10 ms 步進估算。過載、逾時及傳輸錯誤會造成丟包，實際吞吐量只計成功送達的封包。</p>
    {[
      ['dlPacketLossPct', 'DL 傳輸丟包機率', 0, 100, '%', false],
      ['ulPacketLossPct', 'UL 傳輸丟包機率', 0, 100, '%', false],
      ['packetBytes', '封包大小', 64, 9000, 'bytes', true],
      ['queueCapacityPackets', '每 UE 每方向佇列容量', 1, 100000, '封包', true],
      ['queueMaxDelayMs', '佇列封包逾時', 10, 60000, 'ms', true],
      ['baseLatencyMs', '基礎傳輸延遲', 0, 10000, 'ms', false],
      ['rlfSinrThresholdDb', '失聯 SINR 門檻', -50, 30, 'dB', false],
      ['rlfTimeoutSeconds', '低 SINR 持續時間', 1, 60, '秒', true],
      ['rlfPctPerMinute', '額外失聯機率（每 UE 每分鐘）', 0, 100, '%', false],
      ['reestabFailurePct', 'RRC 重建失敗率', 0, 100, '%', false],
      ['contextRetentionSeconds', 'RRC Context 保留時間', 0, 600, '秒', true],
      ['reestabMaxAttempts', 'RRC 重建最多嘗試', 1, 20, '次', true],
      ['reestabWindowSeconds', 'RRC 重建等待上限', 2, 600, '秒', true],
    ].map(([key, label, min, max, unit, integer]) => <label key={key} style={{ display: 'block', margin: '8px 0' }}>
      {label} <NumberField aria-label={label} min={min} max={max} step={integer ? 1 : 0.1}
        integer={integer} disabled={running} value={settings[key]} style={{ width: 82 }}
        onChange={value => onChange({ ...settings, [key]: value })} /> {unit}
    </label>)}
    <p>Cell 關閉立即失聯；低 SINR 達門檻時間才失聯。重建等待及失敗期間暫停傳輸，重試沿用上方間隔。</p>
  </details>;
}
export function PmPhaseTwoStats({ metrics: m }) {
  const value = key => Number(m[key] || 0);
  const loss = dir => value(`AIRAN.DeliveredPackets${dir}`) + value(`AIRAN.DroppedPackets${dir}`) > 0 ? `${value(`AIRAN.PacketLoss${dir}Pct`).toFixed(2)}%` : '—（無結算封包）';
  const delay = dir => value(`AIRAN.DeliveredPackets${dir}`) ? `${value(`AIRAN.Delay${dir}Ms`).toFixed(2)} ms` : '—（無送達封包）';
  return <div style={{ marginTop: 8 }}>
    <div>累計 DL／UL 平均延遲：{delay('Dl')}／{delay('Ul')}</div>
    <div>累計 DL／UL 丟包率：{loss('Dl')}／{loss('Ul')}</div>
    <div>DL／UL 待傳封包：{value('AIRAN.PendingPacketsDl')}／{value('AIRAN.PendingPacketsUl')}</div>
    <div>RRC 重建：嘗試 {value('RRC.ReEstabAtt')}；有 Context 成功 {value('RRC.ReEstabSuccWithUeContext')}；無 Context 成功 {value('RRC.ReEstabSuccWithoutUeContext')}</div>
    <div>重建失敗：{value('AIRAN.ReestabFailureCount')}；最終斷線：{value('AIRAN.CallDropCount')}</div>
    <div>連線保持率：{Number(m['AIRAN.RetainabilityPct'] ?? 100).toFixed(2)}%（已結束的失聯事件）</div>
  </div>;
}
