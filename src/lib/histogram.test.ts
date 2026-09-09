import { describe, expect, it } from "vitest";
import { buildHistogram } from "./histogram";

describe("histogram state", () => {
  it("preserves the included-object count across bins", () => {
    const values = [0.1, 0.2, 0.2, 0.35, 0.8, 1.2];
    const histogram = buildHistogram(values, 10);
    expect(histogram?.buckets.reduce((sum, value) => sum + value, 0)).toBe(values.length);
    expect(histogram?.buckets).toHaveLength(10);
  });

  it("returns an empty presentation for no objects", () => {
    expect(buildHistogram([], "auto")).toBeNull();
  });
});
