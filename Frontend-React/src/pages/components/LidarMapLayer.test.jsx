import { render } from '@testing-library/react';
import LidarMapLayer from './LidarMapLayer';
const layer = { url: 'data:image/png;base64,test', map: { name: 'test.stcm', widthM: 100, heightM: 20 },
  settings: { visible: true, opacity: 0.6, sizeMode: 'fit', scale: 1, offsetX: 0, offsetY: 0 } };
test('renders an aligned non-interactive SVG image with opacity and visibility control', () => {
  const view = render(<svg><LidarMapLayer layer={layer} areaW={50} areaH={60} /></svg>);
  const image = view.container.querySelector('image');
  expect(image.getAttribute('width')).toBe('1200');
  expect(Number(image.getAttribute('height'))).toBeCloseTo(800 / 6);
  expect(image.getAttribute('opacity')).toBe('0.6');
  expect(image.getAttribute('pointer-events')).toBe('none');
  view.rerender(<svg><LidarMapLayer layer={{ ...layer, settings: { ...layer.settings, visible: false } }} areaW={50} areaH={60} /></svg>);
  expect(view.container.querySelector('image')).toBeNull();
});
