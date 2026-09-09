import { describe, expect, it } from "vitest";
import { patchAnalysisConfig } from "./config";
import type { AnalysisConfig } from "../types/analysis";

const config: AnalysisConfig = {
  targetType: "particle",
  customTargetLabel: "Target",
  foregroundMode: "dark",
  thresholdMethod: "otsu",
  thresholdValue: 0.5,
  adaptiveSensitivity: 0.5,
  smoothing: 1,
  backgroundCorrection: "off",
  opening: 0,
  closing: 0,
  minDiameter: null,
  maxDiameter: null,
  minCircularity: null,
  maxAspectRatio: null,
  excludeBorder: true,
  roi: null,
  calibration: {
    metersPerPixel: null,
    displayUnit: "um",
    confirmed: false,
    source: "unset",
  },
};

describe("AnalysisConfig state", () => {
  it("updates filters without changing segmentation settings", () => {
    const next = patchAnalysisConfig(config, {
      minDiameter: 0.05,
      maxDiameter: 10,
      minCircularity: 0.6,
      maxAspectRatio: 3,
    });
    expect(next.minDiameter).toBe(0.05);
    expect(next.maxDiameter).toBe(10);
    expect(next.minCircularity).toBe(0.6);
    expect(next.maxAspectRatio).toBe(3);
    expect(next.thresholdMethod).toBe("otsu");
    expect(next).not.toBe(config);
  });

  it("keeps calibration explicit instead of inventing physical units", () => {
    const next = patchAnalysisConfig(config, { targetType: "pore" });
    expect(next.calibration.confirmed).toBe(false);
    expect(next.calibration.metersPerPixel).toBeNull();
  });
});
