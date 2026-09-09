import { describe, expect, it } from "vitest";
import {
  bestScaleDisplay,
  formatValue,
  lineLength,
  scaleFromLine,
  toMeters,
} from "./units";

describe("calibration units", () => {
  it("converts nm and µm to the same SI scale", () => {
    expect(toMeters(8.27, "nm")).toBeCloseTo(toMeters(0.00827, "um"), 15);
  });

  it("calculates scale from a known calibration line", () => {
    const line = { start: { x: 10, y: 20 }, end: { x: 131, y: 20 } };
    expect(lineLength(line)).toBe(121);
    expect(scaleFromLine(line, 1, "um")).toBeCloseTo(1e-6 / 121, 15);
  });

  it("chooses a readable scale unit", () => {
    expect(bestScaleDisplay(8.26823e-9)).toEqual({ value: 8.26823, unit: "nm" });
  });

  it("keeps ordinary four-digit measurements readable", () => {
    expect(formatValue(1110)).toBe("1,110");
    expect(formatValue(1_100_000)).toBe("1.10e+6");
  });
});
