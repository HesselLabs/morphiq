import { describe, expect, it } from "vitest";
import { isHighlyFragmented, isVerySparseResult } from "./segmentation";
import type { ObjectMeasurement } from "../types/analysis";

function measurements(count: number, pixelArea: number): ObjectMeasurement[] {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    pixelArea,
    excluded: false,
  })) as ObjectMeasurement[];
}

describe("segmentation fragmentation guidance", () => {
  it("flags thousands of mostly one-pixel-scale components", () => {
    expect(isHighlyFragmented(measurements(3368, 2), 1536 * 1024)).toBe(true);
  });

  it("does not flag a dense field of resolved components", () => {
    expect(isHighlyFragmented(measurements(900, 80), 1536 * 1024)).toBe(false);
  });
});

describe("sparse-result guidance", () => {
  it("flags a result that is both sparse and very low in area", () => {
    expect(isVerySparseResult(32, 0.07)).toBe(true);
  });

  it("does not warn for a legitimately populated or high-area result", () => {
    expect(isVerySparseResult(94, 8.4)).toBe(false);
    expect(isVerySparseResult(291, 1.5)).toBe(false);
  });
});
