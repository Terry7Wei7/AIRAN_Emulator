import { cellDisplay } from '../../utils/cellDisplay';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, ResponsiveContainer } from 'recharts';
import { imSummary } from '../utils/imComparison';
import './ImComparisonChart.css';
const fmt = (value,unit='') => Number.isFinite(value) ? `${value.toFixed(2)}${unit}` : '—';
const delta = (value,unit) => Number.isFinite(value) ? `${value>0?'+':''}${fmt(value,unit)}` : '—';
export default function ImComparisonChart({ comparison, sceneId }) {
  const {model,error,pending,target,setTarget,direction,setDirection}=comparison;
  const changing=!!model?.ready && ((model.target && model.target!==target)||(model.direction && model.direction!==direction));
  const points=changing?[]:model?.points || [], cohort=model?.cohort || [], event=model?.comparison;
  const throughput=imSummary(points,'throughput',true), signal=imSummary(points,'sinr');
  const ticks=points.map(p=>p.tick), domain=[Math.min(ticks.length?Math.min(...ticks):0,event?.beforeTick ?? Infinity),Math.max(ticks.length?Math.max(...ticks):1,(event?.afterTick ?? 0)+1)];
  const current=new Map((model?.current || []).map(user=>[user.ueId,user]));
  const phase = !sceneId ? '請先選擇觀察場景。' : !model?.ready ? model?.message || '正在讀取模擬資料…' : pending ? 'IM 命令執行中；保留曲線，命令期間的 tick 不納入 After。'
    : model.phase==='BEFORE' ? '開啟前預覽：目前 Edge 名單會隨模擬變化；開啟 IM 時固定名單。'
    : model.phase==='CLOSED' ? `IM 已關閉；After 截止於 Tick ${event?.endTick}。`
    : model.phase==='ENDED' ? '本輪模擬已結束，保留比較結果。' : '固定追蹤開啟前 Edge UE；收集開啟後的有效 tick。';
  return <div className="im-comparison">
    <p>Edge：（SIR ≤ 12 dB，或 Serving／最強同頻鄰站 RSRP 差距絕對值 &lt; 12 dB，或 Serving RSRP ≤ −80 dBm），且 INR ≥ 0 dB。干擾功率加總所有同頻啟用鄰站；未連線 UE 不納入。</p>
    <p>干擾損失 ΔSINR = SNR − SINR = 10log₁₀(1 + I/N)；INR ≥ 0 dB 等同損失 ≥ 約 3.01 dB。此處為全鄰站功率估計，雜訊依單一 PRB 頻寬與 Noise Figure（預設 7 dB）計算，不含 RB 重疊／活動率權重，與下方實際模擬 SINR 曲線分開。</p>
    <div className="im-controls"><label>Edge UE<select aria-label="IM Edge UE" disabled={pending || !model?.ready} value={target} onChange={e=>setTarget(e.target.value)}><option value="all">全部 Edge UE 平均</option>{cohort.map(user=><option key={user.ueId} value={user.ueId}>{user.ueId} · 開啟前 {cellDisplay(user.ruId)}</option>)}</select></label>
      <label>吞吐量<select aria-label="IM 吞吐量方向" value={direction} disabled={pending} onChange={e=>setDirection(e.target.value)}><option value="dl">DL Throughput (Mbps)</option><option value="ul">UL Throughput (Mbps)</option></select></label>
      <span>{event?'固定名單':'預覽名單'}：{cohort.length} 個 UE · 前後各最多 30 個有效 tick</span></div>
    <p role="status">{changing?'正在讀取所選 UE／吞吐量方向…':phase}</p>{error && <p role="alert" className="im-error">{error}</p>}
    {model?.ready && !cohort.length && <p>本次觀察名單沒有 Edge UE，不建立前後效益數值。</p>}
    <h3>{direction.toUpperCase()} Throughput · 前後比較</h3>
    <div className="im-summary-grid">
      <Card label="Before · 平均吞吐量" value={fmt(throughput.beforeAvg,' Mbps')} detail={`${throughput.beforeCount}/30 個有效 tick`} />
      <Card label="After · 平均吞吐量" value={fmt(throughput.afterAvg,' Mbps')} detail={`${throughput.afterCount}/30 個有效 tick`} />
      <Card label="Delta · 吞吐量變化" value={delta(throughput.delta,' Mbps')} />
      <Card label="Delta · 效益提升" value={delta(throughput.deltaPct,'%')} detail={throughput.beforeAvg===0?'Before 為 0，僅比較絕對增量':'(After − Before) / Before × 100%'} />
    </div>
    <MetricChart points={points} prefix="throughput" unit="Mbps" event={event} domain={domain} syncId={`im-${sceneId}`} />
    <h3>SINR · 前後比較</h3>
    <div className="im-summary-grid">
      <Card label="Before · 平均 SINR" value={fmt(signal.beforeAvg,' dB')} detail={`${signal.beforeCount}/30 個有效 tick`} />
      <Card label="After · 平均 SINR" value={fmt(signal.afterAvg,' dB')} detail={`${signal.afterCount}/30 個有效 tick`} />
      <Card label="Delta · SINR 改善" value={delta(signal.delta,' dB')} detail="After − Before，以 dB 比較" />
    </div>
    <MetricChart points={points} prefix="sinr" unit="dB" event={event} domain={domain} syncId={`im-${sceneId}`} />
    <p>兩圖共用模擬 tick 時間軸。Before 取命令開始前最近 30 個有效值，After 取成功後最先 30 個有效值；不足時顯示實際樣本數。不同指標可能有不同有效樣本數。</p>
    <p>群組平均要求固定名單內每個 UE 都有該指標，缺值時整個 tick 不計入；不以其他 UE 補位。換手仍追蹤同一 UE。移動、人數變化與換手也會影響結果。</p>
    <div className="im-ue-table"><table><caption>Edge UE 清單 · {event?'開啟前固定名單':'目前預覽'}</caption><thead><tr><th>UE</th><th>Serving Cell（前 → 現在）</th><th>Serving RSRP（前）</th><th>最強同頻鄰站（前）</th><th>Neighbor RSRP（前）</th><th>差距</th><th>SIR（前）</th><th>INR（前）</th><th>SNR（前）</th><th>估計 SINR（前）</th><th>干擾損失 ΔSINR（前）</th><th>判定原因（前）</th><th>目前 Edge 狀態</th></tr></thead><tbody>
      {cohort.map(user=>{const now=current.get(user.ueId);return <tr key={user.ueId}><td>{user.ueId}</td><td>{cellDisplay(user.ruId)} → {cellDisplay(now?.eligible?now.ruId:'未連線')}</td><td>{fmt(user.servingRsrp,' dBm')}</td><td>{cellDisplay(user.neighborRuId || '—')}</td><td>{fmt(user.neighborRsrp,' dBm')}</td><td>{fmt(user.differenceDb,' dB')}</td><td>{fmt(user.sirDb,' dB')}</td><td>{fmt(user.inrDb,' dB')}</td><td>{fmt(user.snrDb,' dB')}</td><td>{fmt(user.interferenceSinrDb,' dB')}</td><td>{fmt(user.deltaSinrDb,' dB')}</td><td>{user.reason}</td><td>{!now?'本 tick 無資料':!now.eligible?now.reason:now.edge?'Edge':'非 Edge'}</td></tr>;})}
    </tbody></table></div>
  </div>;
}
function Card({label,value,detail}){return <div className="im-summary-card"><div>{label}</div><strong>{value}</strong>{detail&&<small>{detail}</small>}</div>;}
function MetricChart({points,prefix,unit,event,domain,syncId}){
  return <div className="im-chart" aria-label={unit==='Mbps'?'IM 吞吐量折線圖':'IM SINR 折線圖'}>
    <ResponsiveContainer width="100%" height="100%"><LineChart data={points} syncId={syncId} margin={{top:25,right:30,bottom:15,left:10}}>
      <CartesianGrid stroke="#567782" strokeDasharray="3 3"/><XAxis dataKey="tick" type="number" domain={domain} allowDecimals={false} tickFormatter={tick=>`Tick ${tick}`} minTickGap={35}/>
      <YAxis domain={unit==='Mbps'?[0,'auto']:['auto','auto']} width={65} label={{value:unit,position:'insideTopLeft',offset:-20}}/>
      <Tooltip labelFormatter={tick=>`Tick ${tick}`} formatter={value=>fmt(Number(value),` ${unit}`)}/><Legend/>
      {event&&<ReferenceLine x={event.afterTick+.5} stroke="#bacfd6" strokeDasharray="5 5" label="IM 開啟成功"/>}
      {event&&event.afterTick>event.beforeTick&&<ReferenceLine x={event.beforeTick+.5} stroke="#94a3b8" strokeDasharray="2 2" label="開始下發"/>}
      {event?.endTick!=null&&event.endTick+.5<=domain[1]&&<ReferenceLine x={event.endTick+.5} stroke="#ffb4b4" strokeDasharray="5 5" label="IM 關閉"/>}
      <Line name="Before · 開啟前" dataKey={`${prefix}Before`} stroke="#91bbff" strokeWidth={2} dot={{r:2}} connectNulls={false} isAnimationActive={false}/>
      <Line name="After · 開啟後" dataKey={`${prefix}After`} stroke="#80e1b7" strokeWidth={2} dot={{r:2}} connectNulls={false} isAnimationActive={false}/>
    </LineChart></ResponsiveContainer>
  </div>;
}
