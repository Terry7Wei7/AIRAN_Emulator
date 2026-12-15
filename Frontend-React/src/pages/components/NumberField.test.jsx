import { fireEvent, render, screen } from '@testing-library/react';
import NumberField from './NumberField';

test('clearing a number does not commit zero or NaN', () => {
  const onChange=jest.fn();render(<NumberField aria-label="value" value={300} min={1} onChange={onChange}/>);
  const input=screen.getByLabelText('value');fireEvent.focus(input);fireEvent.change(input,{target:{value:''}});
  expect(input).toHaveValue(null);expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(input,{target:{value:'60'}});expect(onChange).toHaveBeenCalledWith(60);
});
test('allows an intermediate number below the minimum while replacing packet size',()=>{
  const onChange=jest.fn();render(<NumberField aria-label="packet" value={1500} min={64} max={9000} integer onChange={onChange}/>);
  const input=screen.getByLabelText('packet');fireEvent.focus(input);fireEvent.change(input,{target:{value:'1'}});
  expect(input).toHaveValue(1);expect(onChange).not.toHaveBeenCalled();
  fireEvent.change(input,{target:{value:'1000'}});expect(onChange).toHaveBeenCalledWith(1000);
});
test('external state updates cannot erase an active draft; empty blur restores a valid value',()=>{
  const onChange=jest.fn();const {rerender}=render(<NumberField aria-label="value" value={3} onChange={onChange}/>);
  const input=screen.getByLabelText('value');fireEvent.focus(input);fireEvent.change(input,{target:{value:''}});
  rerender(<NumberField aria-label="value" value={4} onChange={onChange}/>);expect(input).toHaveValue(null);
  fireEvent.blur(input);expect(input).toHaveValue(4);expect(onChange).not.toHaveBeenCalled();
});
test('supports negative decimals and ignores disabled edits',()=>{
  const onChange=jest.fn();const {rerender}=render(<NumberField aria-label="value" value={-10} min={-50} max={30} onChange={onChange}/>);
  fireEvent.change(screen.getByLabelText('value'),{target:{value:'-12.5'}});expect(onChange).toHaveBeenCalledWith(-12.5);
  onChange.mockClear();rerender(<NumberField aria-label="value" value={-10} disabled onChange={onChange}/>);
  fireEvent.change(screen.getByLabelText('value'),{target:{value:'20'}});expect(onChange).not.toHaveBeenCalled();
});
