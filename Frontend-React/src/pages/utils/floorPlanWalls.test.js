import { detectFloorPlanWalls, floorPlanLuminance } from './floorPlanWalls';
import { projectLidarWalls } from './lidarWalls';

test('treats transparent pixels as background and uses image coordinates without vertical flipping', () => {
  expect(Array.from(floorPlanLuminance(Uint8Array.from([
    0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 128,
  ])))).toEqual([255, 0, 127]);

  const width = 100;
  const height = 80;
  const luminance = new Uint8Array(width * height).fill(255);
  for (let x = 10; x < 90; x++) luminance[20 * width + x] = 0;
  const map = { width, height, luminance, widthM: width, heightM: height };
  const result = detectFloorPlanWalls(map, { threshold: 105, minLength: 2, maxGap: 0.3 }, { width: 10, height: 8 });
  expect(result.segments).toHaveLength(1);
  const [wall] = projectLidarWalls(result.segments, map, {
    sizeMode: 'fit', scale: 1, offsetX: 0, offsetY: 1,
  }, 12, 8);
  expect(wall.y1).toBeCloseTo(3.05, 1);
  expect(wall.y2).toBeCloseTo(3.05, 1);
  expect(Math.abs(wall.x2 - wall.x1)).toBeGreaterThan(7);
});
