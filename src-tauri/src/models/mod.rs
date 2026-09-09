use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum AnalysisTarget {
    #[default]
    Particle,
    Pore,
    DispersedPhase,
    Agglomerate,
    Custom,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum ForegroundMode {
    #[default]
    Dark,
    Bright,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum ThresholdMethod {
    #[default]
    Otsu,
    Adaptive,
    LocalContrast,
    Manual,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub enum BackgroundCorrection {
    #[default]
    Off,
    Light,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ReportFormat {
    Docx,
    Pdf,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum LengthUnit {
    Nm,
    #[default]
    Um,
    Mm,
    Px,
}

impl LengthUnit {
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Nm => "nm",
            Self::Um => "µm",
            Self::Mm => "mm",
            Self::Px => "px",
        }
    }

    pub fn meters(self) -> Option<f64> {
        match self {
            Self::Nm => Some(1e-9),
            Self::Um => Some(1e-6),
            Self::Mm => Some(1e-3),
            Self::Px => None,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Roi {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

impl Roi {
    pub fn contains(self, x: u32, y: u32) -> bool {
        x >= self.x
            && y >= self.y
            && x < self.x.saturating_add(self.width)
            && y < self.y.saturating_add(self.height)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Calibration {
    pub meters_per_pixel: Option<f64>,
    pub display_unit: LengthUnit,
    pub confirmed: bool,
    pub source: String,
}

impl Default for Calibration {
    fn default() -> Self {
        Self {
            meters_per_pixel: None,
            display_unit: LengthUnit::Um,
            confirmed: false,
            source: "unset".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AnalysisConfig {
    pub target_type: AnalysisTarget,
    pub custom_target_label: String,
    pub foreground_mode: ForegroundMode,
    pub threshold_method: ThresholdMethod,
    pub threshold_value: f64,
    pub adaptive_sensitivity: f64,
    pub smoothing: u8,
    pub background_correction: BackgroundCorrection,
    pub opening: u8,
    pub closing: u8,
    pub min_diameter: Option<f64>,
    pub max_diameter: Option<f64>,
    pub min_circularity: Option<f64>,
    pub max_aspect_ratio: Option<f64>,
    pub exclude_border: bool,
    pub roi: Option<Roi>,
    pub calibration: Calibration,
}

impl Default for AnalysisConfig {
    fn default() -> Self {
        Self {
            target_type: AnalysisTarget::Particle,
            custom_target_label: "Target".into(),
            foreground_mode: ForegroundMode::Dark,
            threshold_method: ThresholdMethod::Otsu,
            threshold_value: 0.5,
            adaptive_sensitivity: 0.5,
            smoothing: 1,
            background_correction: BackgroundCorrection::Off,
            opening: 0,
            closing: 0,
            min_diameter: None,
            max_diameter: None,
            min_circularity: None,
            max_aspect_ratio: None,
            exclude_border: true,
            roi: None,
            calibration: Calibration::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalibrationSuggestion {
    pub meters_per_pixel: f64,
    pub display_value: f64,
    pub display_unit: LengthUnit,
    pub source: String,
    pub requires_confirmation: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageInfo {
    pub filename: String,
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub bit_depth: u8,
    pub channels: u8,
    pub color_model: String,
    pub preview_width: u32,
    pub preview_height: u32,
    pub suggested_roi: Option<Roi>,
    pub metadata_calibration: Option<CalibrationSuggestion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenImageResponse {
    pub session_id: String,
    pub image: ImageInfo,
    pub preview_data_url: String,
    pub config: AnalysisConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoundingBox {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectMeasurement {
    pub id: u32,
    pub pixel_area: u64,
    pub area: f64,
    pub area_unit: String,
    pub equivalent_diameter: f64,
    pub diameter_unit: String,
    pub perimeter: f64,
    pub circularity: f64,
    pub bbox: BoundingBox,
    pub bbox_width: f64,
    pub bbox_height: f64,
    pub aspect_ratio: f64,
    pub centroid_x: f64,
    pub centroid_y: f64,
    pub touches_border: bool,
    pub excluded: bool,
    pub exclusion_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Statistics {
    pub objects: usize,
    pub mean: Option<f64>,
    pub median: Option<f64>,
    pub std_dev: Option<f64>,
    pub d10: Option<f64>,
    pub d50: Option<f64>,
    pub d90: Option<f64>,
    pub area_fraction_percent: f64,
    pub diameter_unit: String,
    pub distribution_basis: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisResult {
    pub config: AnalysisConfig,
    pub applied_threshold: f64,
    pub mask_data_url: String,
    pub overlay_data_url: String,
    pub measurements: Vec<ObjectMeasurement>,
    pub statistics: Statistics,
    pub processing_ms: u128,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectSelectionResponse {
    pub measurement: Option<ObjectMeasurement>,
    pub overlay_data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionFile {
    pub schema_version: u32,
    pub image_path: String,
    pub config: AnalysisConfig,
    pub manual_exclusions: Vec<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenSessionResponse {
    pub opened: OpenImageResponse,
    pub analysis: AnalysisResult,
}
