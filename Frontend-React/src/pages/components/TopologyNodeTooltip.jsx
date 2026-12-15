import { cellDisplay } from '../../utils/cellDisplay';
import React from 'react';
import { TwinBadge, TwinDifferences } from '../digitalTwin/TwinDetails';

const value = (number, unit = '') => typeof number === 'number' && Number.isFinite(number) ? `${Number(number.toFixed(2))}${unit}` : '—';
export default function TopologyNodeTooltip({ node, kind, ues = [] }) {
  if (!node) return null;
  const ru = kind === 'ru';
  const serving = node.cell_measurements?.find(m => m.ru_id === node.servingRuId);
  return <div role="tooltip" style={{ position: 'absolute', top: 8, right: 8, zIndex: 100,
    pointerEvents: 'none', background: 'var(--overlay-gradient)', color: 'var(--text-primary)', border: '1px solid var(--line)',
    borderRadius: 10, padding: '12px 14px', fontSize: 'var(--type-detail)', lineHeight: 1.7,
    width: 'min(280px, calc(100% - 16px))', boxSizing: 'border-box', maxHeight: 'calc(100% - 16px)',
    overflow: 'hidden', overflowWrap: 'anywhere', boxShadow: '0 8px 24px #0f172a26' }}>
    <strong style={{ color: ru ? '#75dded' : '#80e1b7', fontSize: 'var(--type-label)' }}>{cellDisplay(node.id)} · {ru ? "Cell" : 'UE'}</strong>
    <TwinBadge twin={node.twin} />
    <div>狀態：{ru ? node.enabled === false ? '關閉' : '開啟' : node.active === false ? '未啟用／已離場' : '啟用'}</div>
    <div>位置：X {value(node.x)} / Y {value(node.y)} m</div>
    {ru ? <>
      <div>gNB：{node.twin?.binding?.gnbId ?? node.gnb_id ?? node.gnbId ?? '—'} · PCI：{node.twin?.sourcePci ?? node.pci ?? '—'}</div>
      <div>NCI：{node.nci ?? '—'}</div>
      <div>Frequency：{node.frequency ?? node.Frequency ?? '—'} · PLMN：{node.plmn ?? '—'}</div>
      <div>發射功率：{value(node.tx_power, ' dBm')}</div>
      <div>Azimuth：{value(node.azimuth, '°')} · Tilt：{value(node.tilt, '°')}</div>
      <div>Serving UE：{ues.filter(ue => ue.servingRuId === node.id && ue.active !== false && ue.pmConnected !== false).length}</div>
    </> : <>
      <div>Serving Cell：{cellDisplay(node.servingRuId ?? '—')}</div>
      <div>移動速度：{value(node.speed, ' km/h')}</div>
      <div>需求 DL／UL：{value(node.dl_demand)} / {value(node.ul_demand)} Mbps</div>
      <div>實際 DL／UL：{value(node.dlThroughput)} / {value(node.ulThroughput)} Mbps</div>
      <div>RSRP：{value(node.calculatedRsrp ?? serving?.rsrp_dbm, ' dBm')}</div>
      <div>SINR：{value(node.calculatedSinr ?? serving?.sinr_db, ' dB')}</div>
      <div>CQI：{node.cqi ?? '—'} · MCS：{node.mcsIndex ?? '—'}</div>
      <div>RB DL／UL：{value(node.rbWidth)} / {value(node.rbWidthUl)} PRB</div>
    </>}
    <TwinDifferences node={node} />
  </div>;
}
