import { describe, expect, it } from "vitest";
import { cumulativeSeries, histogramBuckets, percentileRank } from "./chart-data";

describe("chart data", () => {
  it("builds readable bucket ranges without losing counts", () => {
    const buckets = histogramBuckets([1, 2, 2, 4], 3);
    expect(buckets).toHaveLength(3);
    expect(buckets.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(4);
    expect(buckets[0].start).toBe(1);
    expect(buckets.at(-1)?.end).toBe(4);
  });

  it("builds a sorted number-weighted cumulative series", () => {
    const series = cumulativeSeries([3, 1, 2]);
    expect(series.map(([value]) => value)).toEqual([1, 2, 3]);
    expect(series[0][1]).toBeCloseTo(100 / 3);
    expect(series[1][1]).toBeCloseTo(200 / 3);
    expect(series[2][1]).toBe(100);
  });

  it("reports the selected value's position among included diameters", () => {
    expect(percentileRank([1, 2, 3, 4], 3)).toBe(75);
    expect(percentileRank([], 3)).toBeNull();
  });
});
