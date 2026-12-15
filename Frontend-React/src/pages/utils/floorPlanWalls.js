import { detectRasterWalls, WALL_DETECTION_DEFAULTS } from './lidarWalls';

export const FLOOR_PLAN_WALL_SOURCE = {
  id: 'floor-plan',
  label: '平面圖',
  metadataKey: 'floor_plan_import',
  defaults: { ...WALL_DETECTION_DEFAULTS, threshold: 105, minLength: 2, maxGap: 0.3 },
  detect: detectFloorPlanWalls,
};

// Composite transparent backgrounds onto white before measuring brightness.
export function floorPlanLuminance(rgba) {
  const pixels = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < pixels.length; i++) {
    const offset = i * 4;
    const alpha = rgba[offset + 3] / 255;
    const brightness = 0.2126 * rgba[offset] + 0.7152 * rgba[offset + 1] + 0.0722 * rgba[offset + 2];
    pixels[i] = Math.round(brightness * alpha + 255 * (1 - alpha));
  }
  return pixels;
}

export function detectFloorPlanWalls(map, options, dimensions) {
  if (!(dimensions?.width > 0 && dimensions?.height > 0)) {
    throw new Error('請先設定有效的場域尺寸');
  }

  return detectRasterWalls({
    ...map,
    resolutionX: dimensions.width / map.width,
    resolutionY: dimensions.height / map.height,
  }, options, (x, y, threshold) => map.luminance[y * map.width + x] <= threshold);
}

export async function readFloorPlan(url, name) {
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('無法讀取平面圖，請確認檔案是可開啟的 PNG 或 JPEG。'));
    image.src = url;
  });
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('此瀏覽器無法讀取平面圖像素。');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

  return {
    name,
    width: canvas.width,
    height: canvas.height,
    widthM: image.naturalWidth,
    heightM: image.naturalHeight,
    luminance: floorPlanLuminance(rgba),
  };
}
