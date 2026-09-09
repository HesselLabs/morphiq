import type { AnalysisConfig, AnalysisTarget } from "../types/analysis";

type SegmentationPresetPatch = Pick<
  AnalysisConfig,
  | "thresholdMethod"
  | "adaptiveSensitivity"
  | "smoothing"
  | "backgroundCorrection"
  | "opening"
  | "closing"
>;

const presets: Record<Exclude<AnalysisTarget, "custom">, SegmentationPresetPatch> = {
  particle: {
    thresholdMethod: "otsu",
    adaptiveSensitivity: 0.5,
    smoothing: 1,
    backgroundCorrection: "off",
    opening: 1,
    closing: 0,
  },
  pore: {
    thresholdMethod: "localContrast",
    adaptiveSensitivity: 0.5,
    smoothing: 1,
    backgroundCorrection: "off",
    opening: 1,
    closing: 0,
  },
  dispersedPhase: {
    thresholdMethod: "adaptive",
    adaptiveSensitivity: 0.45,
    smoothing: 1,
    backgroundCorrection: "off",
    opening: 1,
    closing: 1,
  },
  agglomerate: {
    thresholdMethod: "otsu",
    adaptiveSensitivity: 0.5,
    smoothing: 2,
    backgroundCorrection: "light",
    opening: 0,
    closing: 2,
  },
};

export function recommendedPreset(
  target: AnalysisTarget,
): SegmentationPresetPatch | null {
  if (target === "custom") return null;
  return { ...presets[target] };
}
