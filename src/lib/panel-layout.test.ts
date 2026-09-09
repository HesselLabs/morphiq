import { describe, expect, it } from "vitest";
import {
  RIGHT_PANEL_DEFAULT_WIDTH,
  clampRightPanelWidth,
  normalizeStoredRightPanelWidth,
  rightPanelWidthBounds,
} from "./panel-layout";

describe("right panel layout", () => {
  it("uses wider bounds on ordinary and large desktop windows", () => {
    expect(rightPanelWidthBounds(1440)).toEqual({ min: 320, max: 420 });
    expect(rightPanelWidthBounds(1200)).toEqual({ min: 300, max: 340 });
    expect(rightPanelWidthBounds(1100)).toEqual({ min: 280, max: 320 });
  });

  it("keeps the compact 960 px layout stable", () => {
    expect(rightPanelWidthBounds(960)).toEqual({ min: 248, max: 248 });
    expect(clampRightPanelWidth(400, 960)).toBe(248);
  });

  it("normalizes persisted preferences", () => {
    expect(normalizeStoredRightPanelWidth(null)).toBe(RIGHT_PANEL_DEFAULT_WIDTH);
    expect(normalizeStoredRightPanelWidth("392.4")).toBe(392);
    expect(normalizeStoredRightPanelWidth("900")).toBe(420);
    expect(normalizeStoredRightPanelWidth("invalid")).toBe(RIGHT_PANEL_DEFAULT_WIDTH);
  });
});
