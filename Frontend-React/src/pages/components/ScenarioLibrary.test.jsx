import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ScenarioLibrary from './ScenarioLibrary';
const config = { duration: 300, speed: 3, mode: 'random', a3Offset: 3, timeToTrigger: 160,
  dlDemand: 25, ulDemand: 5, timeline: [{ t: 0, count: 10 }], routes: [] };
const fetchOriginal = global.fetch;
afterEach(() => { global.fetch = fetchOriginal; });
function setup(running = false) {
  global.fetch = jest.fn(async url => ({ ok: true, json: async () => url.endsWith('/status') ? { configured: true }
    : url.endsWith('/generate') ? config : [] }));
  const apply = jest.fn();
  render(<ScenarioLibrary currentConfig={config} running={running} onApply={apply} sceneKey={19} />);
  fireEvent.click(screen.getByText('AI 情境生成／情境範本'));
  return apply;
}
test('AI generation is previewed and requires a separate apply action', async () => {
  const apply = setup();
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  fireEvent.change(screen.getByLabelText('情境名稱'), { target: { value: '情境A' } });
  fireEvent.change(screen.getByLabelText('情境描述'), { target: { value: '10 個 UE' } });
  fireEvent.click(screen.getByText('AI 生成預覽'));
  expect(await screen.findByLabelText('情境預覽')).toBeTruthy();
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('套用至目前場景'));
  expect(apply).toHaveBeenCalledWith(config, '情境A');
});
test('running simulation blocks apply but allows capturing a preset', async () => {
  setup(true);
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByText('擷取目前設定'));
  expect(screen.getByText('套用至目前場景')).toBeDisabled();
});
