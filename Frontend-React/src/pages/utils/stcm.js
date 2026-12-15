// Supported STCM v1 composite container: length-prefixed layers and raw signed grid cells.
export function parseStcm(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength > 50 * 1024 * 1024) throw new Error('STCM 檔案上限為 50 MB');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fail = message => { throw new Error(`無法讀取 STCM：${message}`); };
  const need = (offset, size, end = bytes.byteLength) => {
    if (offset < 0 || size < 0 || offset + size > end) fail('檔案不完整或圖層長度錯誤');
  };
  need(0, 18);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'STCM') fail('檔頭不是 STCM');
  if (view.getUint16(4, true) !== 18 || [6, 8, 10].some(offset => view.getUint16(offset, true) !== 1)) {
    fail('目前僅支援 STCM v1 未壓縮網格地圖');
  }
  const layerCount = view.getUint32(12, true);
  if (!layerCount || layerCount > 1024) fail('圖層數量不合理');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let offset = 18;
  const maps = [];
  for (let layer = 0; layer < layerCount; layer++) {
    need(offset, 6);
    const length = view.getUint32(offset, true), end = offset + length;
    if (length < 6) fail('圖層長度錯誤');
    need(offset, length);
    let cursor = offset + 4;
    const count = view.getUint16(cursor, true); cursor += 2;
    if (count > 256) fail('圖層屬性過多');
    const text = () => {
      need(cursor, 2, end);
      const size = view.getUint16(cursor, true); cursor += 2;
      if (size > 4096) fail('屬性文字過長');
      need(cursor, size, end);
      const value = decoder.decode(bytes.subarray(cursor, cursor + size)); cursor += size;
      return value;
    };
    const metadata = Object.create(null);
    for (let i = 0; i < count; i++) { const key = text(); metadata[key] = text(); }
    if (metadata.type === 'vnd.slamtec.map-layer/vnd.grid-map+binary') {
      const width = Number(metadata.dimension_width), height = Number(metadata.dimension_height);
      const resolutionX = Number(metadata.resolution_x), resolutionY = Number(metadata.resolution_y);
      const originX = Number(metadata.origin_x), originY = Number(metadata.origin_y);
      if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
        || width > 8192 || height > 8192 || width * height > 16000000) fail('網格尺寸不支援');
      if (![resolutionX, resolutionY].every(v => Number.isFinite(v) && v > 0) || ![originX, originY].every(Number.isFinite)) fail('解析度或原點無效');
      if (end - cursor !== width * height) fail('網格資料長度與尺寸不符，可能是其他編碼版本');
      maps.push({ width, height, resolutionX, resolutionY, originX, originY,
        widthM: width * resolutionX, heightM: height * resolutionY,
        usage: metadata.usage, cells: bytes.slice(cursor, end), layerCount });
    }
    offset = end;
  }
  if (offset !== bytes.byteLength) fail('檔案含不支援的尾端資料');
  const map = maps.find(item => item.usage === 'explore') || maps[0];
  if (!map) fail('找不到可顯示的網格掃描圖層');
  return map;
}

export function stcmRgba(map, mode = 'obstacles') {
  const rgba = new Uint8ClampedArray(map.width * map.height * 4);
  for (let row = 0; row < map.height; row++) for (let col = 0; col < map.width; col++) {
    const value = map.cells[row * map.width + col];
    const signed = value < 128 ? value : value - 256;
    const pixel = ((map.height - 1 - row) * map.width + col) * 4;
    const gray = signed + 128;
    rgba[pixel] = gray; rgba[pixel + 1] = gray; rgba[pixel + 2] = gray;
    rgba[pixel + 3] = mode === 'obstacles' ? (signed < 0 ? 255 : 0) : (value === 0 ? 80 : 255);
  }
  return rgba;
}
export function stcmImage(map, mode) {
  const canvas = document.createElement('canvas');
  canvas.width = map.width; canvas.height = map.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('瀏覽器無法建立光達圖層');
  const image = context.createImageData(map.width, map.height);
  image.data.set(stcmRgba(map, mode)); context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
export function lidarBounds(map, areaW, areaH, settings) {
  const fit = Math.min(areaW / map.widthM, areaH / map.heightM);
  const scale = (settings.sizeMode === 'actual' ? 1 : fit) * settings.scale;
  const width = map.widthM * scale, height = map.heightM * scale;
  return { x: (areaW - width) / 2 + settings.offsetX, y: (areaH - height) / 2 + settings.offsetY, width, height };
}
