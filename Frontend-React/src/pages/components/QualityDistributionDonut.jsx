import { APP_THEME as C } from '../../theme';
import { QUALITY_LEVELS } from '../utils/qualityDistribution';

const colors = [C.cyan, C.green, C.yellow, C.red];

function Ring({ entries, total, radius, width }) {
  let offset = 0;

  return <g transform="rotate(-90 100 100)" fill="none" strokeWidth={width}>
    <circle cx="100" cy="100" r={radius} stroke={C.border} />
    {entries.map(([label, count], index) => {
      if (!count || !total) return null;
      const share = count / total * 100;
      const segment = <circle key={label} cx="100" cy="100" r={radius} pathLength="100"
        stroke={colors[index]} strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={-offset} />;
      offset += share;
      return segment;
    })}
  </g>;
}

function Measurement({ entry, total }) {
  const [label, count] = entry;
  const threshold = label.slice(label.indexOf(' ') + 1);
  const percent = total ? Number((count / total * 100).toFixed(1)) : 0;
  return <td>
    <strong>{count} ({percent}%)</strong>
    <small>{threshold}</small>
  </td>;
}

export default function QualityDistributionDonut({ rsrp, sinr, ueCount }) {
  const rsrpEntries = Object.entries(rsrp);
  const sinrEntries = Object.entries(sinr);
  const rsrpTotal = rsrpEntries.reduce((total, [, count]) => total + count, 0);
  const sinrTotal = sinrEntries.reduce((total, [, count]) => total + count, 0);

  return <div className="overview-quality-donut">
    <figure>
      <svg viewBox="0 0 200 200" role="img" aria-label={`外圈 RSRP，內圈 SINR，共 ${ueCount} 台 UE`}>
        <Ring entries={rsrpEntries} total={rsrpTotal} radius={84} width={21} />
        <Ring entries={sinrEntries} total={sinrTotal} radius={58} width={17} />
        <text x="100" y="100" textAnchor="middle" dominantBaseline="central" className="overview-quality-donut-count">{ueCount} UE</text>
      </svg>
      <figcaption>外圈 RSRP · 內圈 SINR</figcaption>
    </figure>
    <table aria-label="RSRP 與 SINR 品質分布明細">
      <thead>
        <tr>
          <th scope="col">等級</th>
          <th scope="col">RSRP (dBm)<small>{rsrpTotal} 筆量測</small></th>
          <th scope="col">SINR (dB)<small>{sinrTotal} 筆量測</small></th>
        </tr>
      </thead>
      <tbody>
        {QUALITY_LEVELS.map((level, index) => (
          <tr key={level}>
            <th scope="row"><span aria-hidden="true" className="overview-quality-swatch" style={{ backgroundColor: colors[index] }} />{level}</th>
            <Measurement entry={rsrpEntries[index]} total={rsrpTotal} />
            <Measurement entry={sinrEntries[index]} total={sinrTotal} />
          </tr>
        ))}
      </tbody>
    </table>
  </div>;
}
