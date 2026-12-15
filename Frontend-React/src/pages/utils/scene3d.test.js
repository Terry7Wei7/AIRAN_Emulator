import { wallGeometry, positiveDimension } from './scene3d';
test('wall extrusion preserves midpoint, length, angle and custom dimensions', () => {
  expect(wallGeometry({x1: 0, y1: 0, x2: 0, y2: 10, height: 4, thickness: 0.3})).toEqual({length: 10, height: 4, thickness: 0.3, x: 0, z: 5, rotation: -Math.PI / 2});
});
test('legacy walls use dimensions while invalid walls are ignored', () => {
  expect(wallGeometry({x1: 0, y1: 0, x2: 10, y2: 0})).toMatchObject({height: 3, thickness: 0.2});
  expect(wallGeometry({x1: 0, y1: 0, x2: 0, y2: 0})).toBeNull();
  expect(wallGeometry({x1: NaN, y1: 0, x2: 1, y2: 0})).toBeNull();
  expect(positiveDimension(null, 1.5)).toBe(1.5);
});
