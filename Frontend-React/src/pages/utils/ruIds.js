export function getMaxRuIndex(rus) {
  return rus.reduce((max, ru) => {
    const match = /^RU(\d+)$/.exec(String(ru?.id ?? ''));
    const index = match ? Number(match[1]) : 0;
    return Number.isSafeInteger(index) ? Math.max(max, index) : max;
  }, 0);
}
