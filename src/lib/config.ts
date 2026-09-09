import type { AnalysisConfig } from "../types/analysis";

export function patchAnalysisConfig(
  config: AnalysisConfig,
  patch: Partial<AnalysisConfig>,
): AnalysisConfig {
  return { ...config, ...patch };
}
