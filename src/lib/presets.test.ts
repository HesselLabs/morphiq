import { describe, expect, it } from "vitest";
import { recommendedPreset } from "./presets";

describe("transparent target presets", () => {
  it("uses the validated local-contrast starting point for pores", () => {
    expect(recommendedPreset("pore")).toMatchObject({
      thresholdMethod: "localContrast",
      smoothing: 1,
      opening: 1,
      closing: 0,
    });
  });

  it("does not invent a preset for a custom target", () => {
    expect(recommendedPreset("custom")).toBeNull();
  });

  it("returns a copy so applying a preset cannot mutate the catalog", () => {
    const first = recommendedPreset("particle");
    const second = recommendedPreset("particle");
    expect(first).not.toBe(second);
    expect(first).toEqual(second);
  });
});
