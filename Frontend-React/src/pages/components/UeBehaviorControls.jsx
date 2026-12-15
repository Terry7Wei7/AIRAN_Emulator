import { cellDisplay } from '../../utils/cellDisplay';
import { useTopologyColors } from '../digitalTwin/Theme';
import { MODE_LABELS } from '../utils/ueBehavior';
import UeDemandButtons from './UeDemandButtons';
import UeScheduleControls from './UeScheduleControls';
export default function UeBehaviorControls({ ue, routes, zones = [], globalMode, globalSpeed, onBehavior, onDemand }) {
  const COLORS = useTopologyColors();
  const inherited = !ue.behavior?.mode || ue.behavior.mode === 'inherit';
  const behavior = ue.behavior || {};
  const style = { width: '100%', padding: 6, color: COLORS.text, background: COLORS.bg, border: `1px solid ${COLORS.border}`, borderRadius: 4 };
  return <div style={{ margin: '10px 0', fontSize: 'var(--type-detail)', display: 'grid', gap: 10 }}>
    <label><input type="checkbox" checked={inherited} onChange={event => onBehavior({
      mode: event.target.checked ? 'inherit' : globalMode, speed: globalSpeed,
    })} /> 沿用全域移動設定（{MODE_LABELS[globalMode]}）</label>
    {!inherited && <>
      <label>個別移動模式<select aria-label={`${ue.id} 個別移動模式`} style={style} value={behavior.mode}
        onChange={event => onBehavior({ mode: event.target.value })}>
        {['static', 'random', 'route'].map(mode => <option key={mode} value={mode}>{MODE_LABELS[mode]}</option>)}
      </select></label>
      {behavior.mode !== 'static' && <label>移動速度 (km/h)<input aria-label={`${ue.id} 移動速度`} style={style} type="number" min="0" step="0.1"
        value={behavior.speed ?? ue.speed ?? globalSpeed} onChange={event => {
          const speed = event.target.valueAsNumber;
          if (Number.isFinite(speed) && speed >= 0) onBehavior({ speed });
        }} /></label>}
      {behavior.mode === 'route' && <>
        <label>指定路線<select aria-label={`${ue.id} 指定路線`} style={style} value={behavior.routeId || ''}
          onChange={event => onBehavior({ routeId: event.target.value })}>
          <option value="">請選擇路線</option>{routes.map(route => <option key={route.id} value={route.id}>{route.name}</option>)}
        </select></label>
        {!routes.length && <div style={{ color: COLORS.warn }}>先在左側路線庫建立路線。</div>}
        <details><summary>進階：到達終點</summary>
          <select aria-label={`${ue.id} 終點行為`} style={style} value={behavior.loop === false ? 'stop' : 'loop'}
            onChange={event => onBehavior({ loop: event.target.value === 'loop' })}>
            <option value="loop">循環（回到起點）</option><option value="stop">停在終點</option>
          </select>
        </details>
      </>}
    </>}
    {(inherited ? globalMode : behavior.mode) === 'random' && zones.length > 0 && <label>活動區域 Cell
      <select aria-label={`${ue.id} 活動區域 RU`} value={behavior.zoneRuId || ue.zoneRuId || ''} style={style}
        onChange={event => onBehavior({ zoneRuId: event.target.value })}>
        <option value="">自動選最近 Cell</option>{zones.map(zone => <option key={zone.ruId} value={zone.ruId}>{cellDisplay(zone.ruId)}</option>)}
      </select>
    </label>}
    <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)' }}>個別設定的 UE 會保留，不受人口曲線刪減。</div>
    <UeScheduleControls ue={ue} onBehavior={onBehavior} />
    <div>流量需求快捷設定<UeDemandButtons ue={ue} onChange={onDemand} /></div>
  </div>;
}
