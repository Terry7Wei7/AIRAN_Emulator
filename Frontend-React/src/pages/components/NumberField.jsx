import { useEffect, useRef, useState } from 'react';

const display = value => typeof value === 'number' && !Number.isFinite(value) ? '' : String(value ?? '');

/** Keep editing text separate from committed numeric state. Never publish NaN or an empty-string zero. */
export default function NumberField({ value, onChange, min, max, integer = false, onFocus, onBlur, ...props }) {
  const [draft, setDraft] = useState(() => display(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setDraft(display(value)); }, [value]);
  const parse = text => {
    if (!text.trim()) return null;
    const number = Number(text);
    return Number.isFinite(number) && (min == null || number >= min) && (max == null || number <= max)
      && (!integer || Number.isInteger(number)) ? number : null;
  };
  return <input {...props} type="number" min={min} max={max} value={draft}
    onFocus={event => { focused.current = true; onFocus?.(event); }}
    onChange={event => {
      if (props.disabled || props.readOnly) return;
      const text = event.target.value;
      setDraft(text);
      const number = parse(text);
      if (number !== null && number !== value) onChange?.(number);
    }}
    onBlur={event => {
      focused.current = false;
      const number = parse(draft);
      if (number !== null) {
        if (number !== value) onChange?.(number);
        setDraft(String(number));
      } else setDraft(display(value));
      onBlur?.(event);
    }} />;
}
