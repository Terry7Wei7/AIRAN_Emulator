import fs from 'fs';
import path from 'path';
import { TextDecoder } from 'util';
import { parseStcm, stcmRgba, lidarBounds } from './stcm';
global.TextDecoder = TextDecoder;
const realMap = () => new Uint8Array(fs.readFileSync(path.resolve(__dirname, '../good-20261006.stcm')));

test('parses the provided real six-layer STCM and reads exact grid data bounds', () => {
  const parsed = parseStcm(realMap());
  expect(parsed).toMatchObject({ width: 2151, height: 557, layerCount: 6, usage: 'explore' });
  expect(parsed.cells).toHaveLength(2151 * 557);
  expect(parsed.resolutionX).toBeCloseTo(0.05);
  expect(parsed.widthM).toBeCloseTo(107.55);
  expect(parsed.heightM).toBeCloseTo(27.85);
  expect(parsed.originX).toBeCloseTo(-99.8);
  expect(parsed.originY).toBeCloseTo(-12.1);
});
test('rejects wrong signatures, unsupported versions, truncation and invalid grid dimensions', () => {
  expect(() => parseStcm(new Uint8Array(10))).toThrow();
  const wrong = realMap(); wrong[0] = 0;
  expect(() => parseStcm(wrong)).toThrow('檔頭不是 STCM');
  const version = realMap(); version[6] = 2;
  expect(() => parseStcm(version)).toThrow('目前僅支援');
  const bytes = realMap();
  expect(() => parseStcm(bytes.subarray(0, bytes.length - 10))).toThrow('不完整');
  const widthOffset = Buffer.from(bytes).indexOf(Buffer.from('2151'));
  bytes.set(Buffer.from('9999'), widthOffset);
  expect(() => parseStcm(bytes)).toThrow('網格尺寸');
});
test('converts signed values and flips bottom-left map rows into SVG image orientation', () => {
  const rgba = stcmRgba({ width: 2, height: 2, cells: new Uint8Array([129, 127, 0, 255]) });
  expect([...rgba]).toEqual([128, 128, 128, 0, 127, 127, 127, 255, 1, 1, 1, 255, 255, 255, 255, 0]);
  expect(stcmRgba({ width: 1, height: 1, cells: new Uint8Array([0]) }, 'grayscale')[3]).toBe(80);
});
test('fits using physical dimensions and supports true scale and meter offsets', () => {
  const map = { widthM: 100, heightM: 20 };
  const settings = { sizeMode: 'fit', scale: 1, offsetX: 0, offsetY: 0 };
  expect(lidarBounds(map, 50, 60, settings)).toEqual({ x: 0, y: 25, width: 50, height: 10 });
  expect(lidarBounds(map, 50, 60, { ...settings, sizeMode: 'actual', offsetX: 2, offsetY: -3 }))
    .toEqual({ x: -23, y: 17, width: 100, height: 20 });
});
