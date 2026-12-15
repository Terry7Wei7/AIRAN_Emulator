import { useTopologyColors } from '../digitalTwin/Theme';

const PRESETS = [
  { label: '文字訊息', icon: '💬', dl: 2, ul: 1 },
  { label: '視訊通話', icon: '📹', dl: 25, ul: 5 },
  { label: '串流影片', icon: '▶', dl: 100, ul: 20 },
];

export default function UeDemandButtons({ ue, onChange }) {
  const COLORS = useTopologyColors();
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 8 }}>
    {PRESETS.map(preset => {
      const active = Number(ue.dl_demand) === preset.dl && Number(ue.ul_demand) === preset.ul;
      return <button key={preset.label} type="button"
        aria-label={`${ue.id} ${preset.label}，DL ${preset.dl}、UL ${preset.ul} Mbps`}
        aria-pressed={active} title={`${preset.label} · DL ${preset.dl} / UL ${preset.ul} Mbps`}
        onClick={event => { event.stopPropagation(); onChange({ dl_demand: preset.dl, ul_demand: preset.ul }); }}
        style={{ padding: '5px 7px', borderRadius: 5, cursor: 'pointer', fontSize: 'var(--type-detail)',
          border: `1px solid ${active ? COLORS.ue : COLORS.border}`,
          color: active ? COLORS.ue : COLORS.muted, background: active ? COLORS.ue + '18' : COLORS.bg }}>
        <span aria-hidden="true" style={{ marginRight: 4 }}>{preset.icon}</span>{preset.label}
      </button>;
    })}
  </div>;
}
