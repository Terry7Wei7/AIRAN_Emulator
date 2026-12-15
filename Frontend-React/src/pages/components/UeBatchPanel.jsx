import { useState } from 'react';
import NumberField from './NumberField';
export default function UeBatchPanel({ ids, groups, affectedCount, disabled, onClear, onAssign, onDemand }) {
  const [groupId, setGroupId] = useState(''), [dl, setDl] = useState(25), [ul, setUl] = useState(5);
  if (!ids.length) return null;
  return <section className="ue-batch-panel" aria-label="UE 批次操作">
    <strong>已選取 {ids.length} 個 UE</strong><button type="button" onClick={onClear}>取消選取</button>
    <p>{ids.join('、')}</p>
    <fieldset disabled={disabled}>
      <label>批次加入群組<select aria-label="批次加入群組" value={groupId} onChange={e => setGroupId(e.target.value)}>
        <option value="">移出群組</option>{groups.map(g => <option value={g.id} key={g.id}>{g.name}</option>)}
      </select></label><button type="button" onClick={() => onAssign(groupId)}>套用群組</button>
      <small>加入群組會沿用該群組的路線、行為與流量；移出後保留目前個別設定。</small>
      <label>批次 DL (Mbps)<NumberField aria-label="批次 DL" value={dl} min={0} onChange={setDl} /></label>
      <label>批次 UL (Mbps)<NumberField aria-label="批次 UL" value={ul} min={0} onChange={setUl} /></label>
      <div className="canvas-tools">{[['文字訊息',2,1],['視訊通話',25,5],['串流影片',100,20]].map(([name,d,u]) => <button type="button" key={name} onClick={() => {setDl(d);setUl(u);}}>{name}</button>)}</div>
      <small>流量將更新 {affectedCount} 個 UE；選到群組成員時會套用整個群組，保持群組設定一致。</small>
      <button type="button" onClick={() => onDemand({dl_demand:dl,ul_demand:ul})}>套用流量</button>
    </fieldset>
    {disabled && <small>停止模擬後可批次修改。</small>}
  </section>;
}
