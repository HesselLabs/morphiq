import { buildHistogram } from "./histogram";

export interface HistogramBucket {
  start: number;
  end: number;
  center: number;
  count: number;
}

export function histogramBuckets(
  values: number[],
  bins: number | "auto",
): HistogramBucket[] {
  const histogram = buildHistogram(values, bins);
  if (!histogram) return [];
  const step = (histogram.max - histogram.min) / histogram.buckets.length;
  return histogram.buckets.map((count, index) => {
    const start = histogram.min + index * step;
    const end = start + step;
    return { start, end, center: start + step / 2, count };
  });
}

export function cumulativeSeries(values: number[]): Array<[number, number]> {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.map((value, index) => [value, ((index + 1) / sorted.length) * 100]);
}

export function percentileRank(values: number[], selected: number): number | null {
  if (values.length === 0) return null;
  let atOrBelow = 0;
  for (const value of values) {
    if (value <= selected) atOrBelow += 1;
  }
  return (atOrBelow / values.length) * 100;
}
