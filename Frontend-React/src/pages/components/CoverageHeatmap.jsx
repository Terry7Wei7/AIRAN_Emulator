import { memo, useMemo } from 'react';
import { buildCoverageGrid, coverageColor } from '../utils/coverageHeatmap';

export default memo(function CoverageHeatmap({ rus, walls, scene, areaW, areaH, metric, opacity }) {
  const cells = useMemo(() => buildCoverageGrid(rus, walls, scene, areaW, areaH), [rus, walls, scene, areaW, areaH]);
  return <g aria-label={`${metric.toUpperCase()} Coverage Heatmap`} pointerEvents="none" opacity={opacity}>
    {cells.map((cell, index) => <rect key={index}
      x={cell.x * 1200} y={cell.y * 800} width={cell.width * 1200 + 0.1} height={cell.height * 800 + 0.1}
      fill={coverageColor(cell[metric], metric)} />)}
  </g>;
});
