// Shared visual vocabulary for the mockups.
// Plain tool styling: system font, white surfaces, hairline gray borders, one blue
// accent for controls and selection. Subject colors appear only where they mean
// something (assignment headers, report card sections, chart series).

export const t = {
  bg: '#f4f4f4',
  fg: '#1a1a1a',
  card: '#ffffff',
  primary: '#0b57d0',
  primaryFg: '#ffffff',
  muted: '#f0f0f0',
  mutedFg: '#666666',
  hover: '#f6f8fc',
  border: '#e0e0e0',
  rule: '#bdbdbd',
  selection: '#0b57d0',
  selectionFill: 'rgba(11,87,208,0.06)',
  critical: '#c5221f',
  criticalTint: 'rgba(197,34,31,0.08)',
  radius: 4,
  font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
}

export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function page(body, { width = 1366, height = 768, extraCss = '' } = {}) {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
  <style>
    body { margin: 0; font-family: ${t.font}; color: ${t.fg}; background: ${t.bg}; font-size: 13px; line-height: 1.4; -webkit-font-smoothing: antialiased; }
    a { color: ${t.primary}; text-decoration: none; } a:hover { text-decoration: underline; }
    .num { font-variant-numeric: tabular-nums; }
    .label { font-size: 12px; color: ${t.mutedFg}; }
    ${extraCss}
  </style>
</helmet>
<div style="width: ${width}px; height: ${height}px; display: flex; flex-direction: column; overflow: hidden; background: ${t.bg}; position: relative;">
${body}
</div>
</x-dc>
</body>
</html>
`
}

const icons = {
  check:
    '<path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  undo: '<path d="M8 6H4v4M4 10c2-3 5-4 8-4a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  chevron:
    '<path d="M6 8l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  chevronLeft:
    '<path d="M12 5l-5 5 5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  chevronRight:
    '<path d="M8 5l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  close:
    '<path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  search:
    '<circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 13l4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  plus: '<path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  drag: '<circle cx="7" cy="5" r="1.3" fill="currentColor"/><circle cx="13" cy="5" r="1.3" fill="currentColor"/><circle cx="7" cy="10" r="1.3" fill="currentColor"/><circle cx="13" cy="10" r="1.3" fill="currentColor"/><circle cx="7" cy="15" r="1.3" fill="currentColor"/><circle cx="13" cy="15" r="1.3" fill="currentColor"/>',
  print:
    '<path d="M6 8V3h8v5M4 8h12v6H4zM6 14v3h8v-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  lock: '<rect x="5" y="9" width="10" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 9V6a3 3 0 0 1 6 0v3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  file: '<path d="M5 3h7l4 4v10H5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 3v4h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
}

export function icon(name, size = 18, color = 'currentColor') {
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" style="flex: none; color: ${color};" aria-hidden="true">${icons[name]}</svg>`
}

export function button(label, { kind = 'secondary', size = 'md' } = {}) {
  const h = size === 'sm' ? 28 : 32
  const pad = size === 'sm' ? '0 10px' : '0 12px'
  const styles = {
    primary: `background: ${t.primary}; color: ${t.primaryFg}; border: 1px solid ${t.primary};`,
    secondary: `background: ${t.card}; color: ${t.fg}; border: 1px solid ${t.rule};`,
    ghost: `background: transparent; color: ${t.primary}; border: 1px solid transparent;`,
    danger: `background: transparent; color: ${t.critical}; border: 1px solid transparent;`,
  }[kind]
  return `<div style="display: inline-flex; align-items: center; justify-content: center; height: ${h}px; padding: ${pad}; border-radius: ${t.radius}px; font-weight: 500; font-size: 13px; white-space: nowrap; ${styles}">${esc(label)}</div>`
}

export function swatch(color, size = 10) {
  return `<span style="display: inline-block; width: ${size}px; height: ${size}px; border-radius: 2px; background: ${color}; flex: none;"></span>`
}

export function dot(color, size = 10) {
  return `<span style="display: inline-block; width: ${size}px; height: ${size}px; border-radius: 50%; background: ${color}; flex: none;"></span>`
}

// A labeled dropdown as it appears in a toolbar: "Quarter  Q1 v".
export function control(label, value, { width } = {}) {
  const w = width ? `width: ${width}px; box-sizing: border-box;` : ''
  return `<div style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 6px 0 8px; border-radius: ${t.radius}px; border: 1px solid ${t.rule}; background: ${t.card}; font-size: 13px; white-space: nowrap; ${w}">${label ? `<span style="color: ${t.mutedFg};">${esc(label)}</span>` : ''}<span style="font-weight: 500;">${value}</span>${icon('chevron', 16, t.mutedFg)}</div>`
}

export function segmented(options, activeIndex) {
  const items = options
    .map((o, i) => {
      const on = i === activeIndex
      return `<div style="height: 26px; padding: 0 10px; display: flex; align-items: center; font-size: 13px; background: ${on ? t.fg : t.card}; color: ${on ? t.card : t.fg}; border-right: 1px solid ${t.rule};">${esc(o)}</div>`
    })
    .join('')
  return `<div style="display: inline-flex; border: 1px solid ${t.rule}; border-radius: ${t.radius}px; overflow: hidden;">${items}</div>`
}

const tabs = [
  { key: 'grid', label: 'Grid' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'report', label: 'Report cards' },
  { key: 'trends', label: 'Trends' },
  { key: 'setup', label: 'Setup' },
]

export function topBar(active, { savedText = 'Saved' } = {}) {
  const tabHtml = tabs
    .map((tab) => {
      const on = tab.key === active
      return `<div style="display: flex; align-items: center; height: 48px; padding: 0 2px; margin: 0 10px; box-sizing: border-box; border-bottom: 2px solid ${on ? t.primary : 'transparent'}; color: ${on ? t.fg : t.mutedFg}; font-weight: ${on ? 600 : 400}; font-size: 13px;">${tab.label}</div>`
    })
    .join('')
  return `<div style="height: 48px; flex: none; display: flex; align-items: center; padding: 0 16px; gap: 16px; background: ${t.card}; border-bottom: 1px solid ${t.border};">
  <span style="font-weight: 600; font-size: 14px;">Greatbook</span>
  ${control('', 'Room 14 &middot; Grade 4')}
  <div style="display: flex; align-items: center; margin-left: 8px;">${tabHtml}</div>
  <div style="flex: 1;"></div>
  <div style="display: flex; align-items: center; gap: 14px; font-size: 13px;">
    <span style="color: ${t.mutedFg}; display: inline-flex; align-items: center; gap: 4px;">${icon('check', 14)}${esc(savedText)}</span>
    ${button('Undo', { kind: 'ghost', size: 'sm' })}
    ${button('Back up', { kind: 'secondary', size: 'sm' })}
  </div>
</div>`
}

export function toast(message, actionLabel = 'Undo') {
  return `<div style="position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; align-items: center; gap: 16px; height: 40px; padding: 0 6px 0 14px; border-radius: ${t.radius}px; background: #2b2b2b; color: #fff; font-size: 13px; box-shadow: 0 4px 16px rgba(0,0,0,0.25);"><span>${esc(message)}</span><div style="height: 28px; padding: 0 10px; display: flex; align-items: center; border-radius: 3px; color: #9ec5f4; font-weight: 600;">${esc(actionLabel)}</div></div>`
}

export function field(label, control, { hint } = {}) {
  return `<div style="display: flex; flex-direction: column; gap: 4px;"><div class="label">${esc(label)}</div>${control}${hint ? `<div class="label">${esc(hint)}</div>` : ''}</div>`
}

export function input(value, { placeholder = false, width = '100%', suffix } = {}) {
  const color = placeholder ? t.mutedFg : t.fg
  return `<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 32px; padding: 0 8px; width: ${width}; box-sizing: border-box; border-radius: ${t.radius}px; border: 1px solid ${t.rule}; background: ${t.card}; color: ${color}; font-size: 13px;"><span>${esc(value)}</span>${suffix ? `<span style="color: ${t.mutedFg};">${suffix}</span>` : ''}</div>`
}

export function select(value, { width = '100%' } = {}) {
  return input(value, { width, suffix: icon('chevron', 16, t.mutedFg) })
}

export function textarea(value, { height = 72 } = {}) {
  return `<div style="min-height: ${height}px; padding: 6px 8px; box-sizing: border-box; border-radius: ${t.radius}px; border: 1px solid ${t.rule}; background: ${t.card}; font-size: 13px; line-height: 1.45; color: ${t.fg};">${esc(value)}</div>`
}

export function checkbox(on, label) {
  const box = on
    ? `<span style="width: 16px; height: 16px; border-radius: 3px; background: ${t.primary}; color: #fff; display: flex; align-items: center; justify-content: center; flex: none;"><svg width="11" height="11" viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`
    : `<span style="width: 16px; height: 16px; border-radius: 3px; border: 1px solid ${t.rule}; background: ${t.card}; box-sizing: border-box; flex: none;"></span>`
  return `<div style="display: flex; align-items: center; gap: 8px; height: 28px; font-size: 13px;">${box}<span>${esc(label)}</span></div>`
}

export function radio(on, label) {
  const mark = on
    ? `<span style="width: 16px; height: 16px; border-radius: 50%; border: 5px solid ${t.primary}; background: #fff; box-sizing: border-box; flex: none;"></span>`
    : `<span style="width: 16px; height: 16px; border-radius: 50%; border: 1px solid ${t.rule}; background: ${t.card}; box-sizing: border-box; flex: none;"></span>`
  return `<div style="display: flex; align-items: center; gap: 8px; font-size: 13px;">${mark}<span>${esc(label)}</span></div>`
}

export function tag(label, { removable = false, symbol } = {}) {
  return `<div style="display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 ${removable ? 4 : 8}px 0 8px; border-radius: 3px; border: 1px solid ${t.rule}; background: ${t.card}; font-size: 12px; white-space: nowrap;">${symbol ? `<span style="font-size: 13px;">${symbol}</span>` : ''}<span>${esc(label)}</span>${removable ? icon('close', 14, t.mutedFg) : ''}</div>`
}

// An emoji as the symbol for a subject or standard.
export function symbol(emoji, size = 13) {
  return `<span style="font-size: ${size}px; line-height: 1; flex: none;">${emoji}</span>`
}
