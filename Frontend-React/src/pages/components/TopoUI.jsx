// src/pages/TopologyBuilder/components/TopoUI.jsx
// 共用 UI 元件：Tag / Section / Field
// 這三個元件在整個 TopologyBuilder 頁面中反覆使用
import React from 'react';
import NumberField from './NumberField';
import { COLORS } from '../constants';
import { useTopologyColors } from '../digitalTwin/Theme';

// ── 標籤 chip ────────────────────────────────────────────────────────
export function Tag({ children, color = COLORS.accent }) {
  return (
    <span style={{
      background:    color + "22",
      color,
      border:        `1px solid ${color}44`,
      borderRadius:  4,
      padding:       "1px 8px",
      fontSize:      'var(--type-detail)',
      fontFamily:    'var(--font-ui)',
      letterSpacing: "0.04em",
    }}>
      {children}
    </span>
  );
}

// ── 區塊標題 ─────────────────────────────────────────────────────────
export function Section({ title, badge, children }) {
  const COLORS = useTopologyColors();
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <div style={{ width: 3, height: 16, background: COLORS.accent, borderRadius: 2 }} />
        <span style={{
          color:         COLORS.text,
          fontWeight:    600,
          fontSize:      'var(--type-label)',
          letterSpacing: "0.06em",
          textTransform: "uppercase",
        }}>
          {title}
        </span>
        {badge && <Tag>{badge}</Tag>}
      </div>
      {children}
    </div>
  );
}

// ── 表單欄位（支援 input / select）──────────────────────────────────
export function Field({
  label, value, onChange,
  type = "text", min, max, step,
  unit, options, readOnly, effect,
}) {
  const COLORS = useTopologyColors();
  const inputStyle = {
    background:   COLORS.bg,
    border:       `1px solid ${COLORS.border}`,
    borderRadius: 6,
    color:        COLORS.text,
    padding:      "5px 10px",
    fontSize:     'var(--type-detail)',
    outline:      "none",
    width:        "100%",
    minWidth:     0,
    flex:         1,
    boxSizing:    "border-box",
    fontFamily:   'var(--font-ui)',
    opacity:      readOnly ? 0.5 : 1,
  };

  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', marginBottom: 3, letterSpacing: "0.04em" }}>
        {label}
        {effect && <span className="topology-field-effect">{effect}</span>}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        {options ? (
          <select
            aria-label={label}
            value={value}
            onChange={e => onChange(e.target.value)}
            style={inputStyle}
            disabled={readOnly}
          >
            {options.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        ) : type === 'number' ? (
          <NumberField aria-label={label} value={value} onChange={onChange} min={min} max={max} step={step}
            style={inputStyle} readOnly={readOnly} />
        ) : (
          <input aria-label={label}
            type={type}
            value={value}
            onChange={e => onChange(type === "number"
              ? parseFloat(e.target.value)
              : e.target.value
            )}
            min={min} max={max} step={step}
            style={inputStyle}
            readOnly={readOnly}
          />
        )}
        {unit && (
          <span style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', whiteSpace: "nowrap" }}>
            {unit}
          </span>
        )}
      </div>
    </div>
  );
}