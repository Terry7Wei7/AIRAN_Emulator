// Display terminology only. Preserve RU identifiers in state, API payloads and saved scenes.
export function cellDisplay(value) {
  return typeof value === 'string'
    ? value.replace(/\bRU(?=\d|\b)/g, 'Cell').replace(/\bRUs\b/g, 'Cells')
    : value;
}
