import { describe, expect, it } from "vitest";
import { unmodifiedAppShortcut } from "./keyboard";

const target = (tagName: string, isContentEditable = false) =>
  ({ tagName, isContentEditable }) as unknown as EventTarget;

describe("global app shortcuts", () => {
  it("ignores viewer shortcuts while a form control is being edited", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      expect(unmodifiedAppShortcut("1", target(tagName))).toBeNull();
      expect(unmodifiedAppShortcut("2", target(tagName))).toBeNull();
      expect(unmodifiedAppShortcut("3", target(tagName))).toBeNull();
      expect(unmodifiedAppShortcut("f", target(tagName))).toBeNull();
    }
  });

  it("ignores shortcuts in content-editable regions and during composition", () => {
    expect(unmodifiedAppShortcut("1", target("DIV", true))).toBeNull();
    expect(unmodifiedAppShortcut("1", target("DIV"), true)).toBeNull();
  });

  it("keeps shortcuts active outside editable controls", () => {
    expect(unmodifiedAppShortcut("1", target("BUTTON"))).toBe("original");
    expect(unmodifiedAppShortcut("2", null)).toBe("mask");
    expect(unmodifiedAppShortcut("3", target("DIV"))).toBe("overlay");
    expect(unmodifiedAppShortcut("F", target("DIV"))).toBe("fit");
  });
});
