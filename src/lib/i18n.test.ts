import { describe, expect, it } from "vitest";
import { translate, type StringKey } from "./i18n";

describe("localized UI copy", () => {
  it("translates the core workflow into Simplified Chinese", () => {
    const keys: StringKey[] = [
      "openImage",
      "calibration",
      "segmentation",
      "statistics",
      "exportCsv",
    ];
    expect(keys.map((key) => translate("zh-CN", key))).toEqual([
      "打开图像",
      "尺度标定",
      "分割",
      "统计",
      "测量数据 CSV",
    ]);
  });

  it("preserves target-specific scientific wording", () => {
    expect(translate("zh-CN", "particleDistribution")).toBe(
      "颗粒等效圆直径分布",
    );
    expect(translate("zh-CN", "poreDistribution")).toBe(
      "孔洞等效圆直径分布",
    );
  });

  it("explains presets and local contrast without implying recognition", () => {
    expect(translate("zh-CN", "recommendedPreset")).toBe("推荐起始预设");
    expect(translate("zh-CN", "localContrast")).toBe("局部");
    expect(translate("zh-CN", "targetSemanticsHint")).toContain("结果术语");
  });
});
