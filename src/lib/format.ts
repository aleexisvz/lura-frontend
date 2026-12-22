// Abbreviates from 1,000 up (1.98k, 23.5k, 1.2M). Digits are truncated, never rounded up,
// so a counter does not show pages or XP that have not been earned yet.
export function formatCompactNumber(value: number): string {
  if (value < 1_000) return String(value);
  if (value < 10_000) return `${(Math.floor(value / 10) / 100).toFixed(2)}k`;
  if (value < 1_000_000) return `${(Math.floor(value / 100) / 10).toFixed(1)}k`;
  return `${(Math.floor(value / 100_000) / 10).toFixed(1)}M`;
}
