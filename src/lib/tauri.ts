import { invoke } from "@tauri-apps/api/core";
import type {
  AnalysisConfig,
  AnalysisResult,
  ObjectSelectionResponse,
  OpenImageResponse,
  OpenSessionResponse,
  ReportFormat,
} from "../types/analysis";

export const api = {
  openImage: (path: string) =>
    invoke<OpenImageResponse>("open_image", { path }),
  updateAnalysis: (sessionId: string, config: AnalysisConfig) =>
    invoke<AnalysisResult>("update_analysis", { sessionId, config }),
  selectObject: (sessionId: string, x: number, y: number) =>
    invoke<ObjectSelectionResponse>("select_object", {
      sessionId,
      x: Math.max(0, Math.round(x)),
      y: Math.max(0, Math.round(y)),
    }),
  excludeObject: (sessionId: string, objectId: number, excluded: boolean) =>
    invoke<AnalysisResult>("exclude_object", {
      sessionId,
      objectId,
      excluded,
    }),
  restoreObjects: (sessionId: string) =>
    invoke<AnalysisResult>("restore_objects", { sessionId }),
  exportCsv: (sessionId: string, path: string) =>
    invoke<void>("export_csv", { sessionId, path }),
  exportOverlay: (
    sessionId: string,
    path: string,
    showContours: boolean,
    showIds: boolean,
  ) =>
    invoke<void>("export_overlay", {
      sessionId,
      path,
      showContours,
      showIds,
    }),
  exportReport: (
    sessionId: string,
    path: string,
    format: ReportFormat,
    locale: string,
  ) => invoke<void>("export_report", { sessionId, path, format, locale }),
  saveSession: (sessionId: string, path: string) =>
    invoke<void>("save_session", { sessionId, path }),
  openSession: (path: string) =>
    invoke<OpenSessionResponse>("open_session", { path }),
};
