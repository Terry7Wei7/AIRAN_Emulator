import { memo } from 'react';
import { lidarBounds } from '../utils/stcm';
export default memo(function LidarMapLayer({ layer, areaW, areaH }) {
  if (!layer?.url || !layer.map || !layer.settings.visible || !(areaW > 0) || !(areaH > 0)) return null;
  const bounds = lidarBounds(layer.map, areaW, areaH, layer.settings);
  return <image aria-label={`光達圖 ${layer.map.name}`} href={layer.url}
    x={bounds.x / areaW * 1200} y={bounds.y / areaH * 800}
    width={bounds.width / areaW * 1200} height={bounds.height / areaH * 800}
    preserveAspectRatio="none" opacity={layer.settings.opacity} pointerEvents="none" />;
});
