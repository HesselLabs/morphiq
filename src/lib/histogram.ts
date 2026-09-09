export interface HistogramData {
  min: number;
  max: number;
  buckets: number[];
  highest: number;
}

export function buildHistogram(
  values: number[],
  bins: number | "auto",
): HistogramData | null {
  if (values.length === 0) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const count =
    bins === "auto"
      ? Math.min(50, Math.max(6, Math.ceil(Math.log2(values.length) + 1)))
      : Math.max(1, bins);
  const span = max - min || Math.max(Math.abs(max), 1) * 0.1;
  const step = span / count;
  const buckets = new Array<number>(count).fill(0);
  for (const value of values) {
    const index = Math.min(count - 1, Math.floor((value - min) / step));
    buckets[index] += 1;
  }
  return { min, max: min + span, buckets, highest: Math.max(...buckets, 1) };
}
