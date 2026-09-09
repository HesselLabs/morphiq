export type AnalysisTarget =
  | "particle"
  | "pore"
  | "dispersedPhase"
  | "agglomerate"
  | "custom";

export type ForegroundMode = "dark" | "bright";
export type ThresholdMethod = "otsu" | "adaptive" | "localContrast" | "manual";
export type BackgroundCorrection = "off" | "light";
export type LengthUnit = "nm" | "um" | "mm" | "px";
export type ViewerMode = "original" | "mask" | "overlay";
export type InteractionMode = "pan" | "roi" | "calibration";
export type ThemeMode = "system" | "light" | "dark";
export type ReportFormat = "docx" | "pdf";
export type ExclusionReason =
  | "manual"
  | "border"
  | "belowMinimum"
  | "aboveMaximum"
  | "belowCircularity"
  | "aboveAspectRatio";

export interface Roi {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface CalibrationLine {
  start: Point;
  end: Point;
}

export interface Calibration {
  metersPerPixel: number | null;
  displayUnit: LengthUnit;
  confirmed: boolean;
  source: string;
}

export interface AnalysisConfig {
  targetType: AnalysisTarget;
  customTargetLabel: string;
  foregroundMode: ForegroundMode;
  thresholdMethod: ThresholdMethod;
  thresholdValue: number;
  adaptiveSensitivity: number;
  smoothing: number;
  backgroundCorrection: BackgroundCorrection;
  opening: number;
  closing: number;
  minDiameter: number | null;
  maxDiameter: number | null;
  minCircularity: number | null;
  maxAspectRatio: number | null;
  excludeBorder: boolean;
  roi: Roi | null;
  calibration: Calibration;
}

export interface CalibrationSuggestion {
  metersPerPixel: number;
  displayValue: number;
  displayUnit: LengthUnit;
  source: string;
  requiresConfirmation: boolean;
}

export interface ImageInfo {
  filename: string;
  path: string;
  width: number;
  height: number;
  bitDepth: number;
  channels: number;
  colorModel: string;
  previewWidth: number;
  previewHeight: number;
  suggestedRoi: Roi | null;
  metadataCalibration: CalibrationSuggestion | null;
}

export interface OpenImageResponse {
  sessionId: string;
  image: ImageInfo;
  previewDataUrl: string;
  config: AnalysisConfig;
}

export interface BoundingBox extends Roi {}

export interface ObjectMeasurement {
  id: number;
  pixelArea: number;
  area: number;
  areaUnit: string;
  equivalentDiameter: number;
  diameterUnit: string;
  perimeter: number;
  circularity: number;
  bbox: BoundingBox;
  bboxWidth: number;
  bboxHeight: number;
  aspectRatio: number;
  centroidX: number;
  centroidY: number;
  touchesBorder: boolean;
  excluded: boolean;
  exclusionReason: ExclusionReason | null;
}

export interface Statistics {
  objects: number;
  mean: number | null;
  median: number | null;
  stdDev: number | null;
  d10: number | null;
  d50: number | null;
  d90: number | null;
  areaFractionPercent: number;
  diameterUnit: string;
  distributionBasis: "number";
}

export interface AnalysisResult {
  config: AnalysisConfig;
  appliedThreshold: number;
  maskDataUrl: string;
  overlayDataUrl: string;
  measurements: ObjectMeasurement[];
  statistics: Statistics;
  processingMs: number;
}

export interface ObjectSelectionResponse {
  measurement: ObjectMeasurement | null;
  overlayDataUrl: string;
}

export interface OpenSessionResponse {
  opened: OpenImageResponse;
  analysis: AnalysisResult;
}
