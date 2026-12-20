export const formatValue = (value: number, unit: string) => `${value.toFixed(1)}${unit}`;

/** 2026-Q3 -> 26.3Q */
export const shortPeriod = (period: string) => `${period.slice(2, 4)}.${period.slice(6)}Q`;

/** 2026-Q3 -> 2026년 3분기 */
export const longPeriod = (period: string) => `${period.slice(0, 4)}년 ${period.slice(6)}분기`;

/** min~max를 포함하는 1, 2, 5 단위의 눈금 */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const raw = (max - min || 1) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? 10 * magnitude;
  const low = Math.floor(min / step);
  const high = Math.ceil(max / step);
  return Array.from({ length: high - low + 1 }, (_, i) =>
    Number(((low + i) * step).toPrecision(12)),
  );
}
