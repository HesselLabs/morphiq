use std::{
    collections::{HashMap, HashSet},
    sync::{atomic::AtomicU64, Mutex},
};

use image::RgbaImage;

use crate::models::{AnalysisConfig, ImageInfo, ObjectMeasurement};

#[derive(Debug)]
pub struct AnalysisSnapshot {
    pub labels: Vec<u32>,
    pub measurements: Vec<ObjectMeasurement>,
    pub applied_threshold: f64,
}

#[derive(Debug)]
pub struct ImageSession {
    pub info: ImageInfo,
    pub original_rgba: RgbaImage,
    pub grayscale: Vec<u16>,
    pub preview_rgba: RgbaImage,
    pub config: AnalysisConfig,
    pub manual_exclusions: HashSet<u32>,
    pub selected_object: Option<u32>,
    pub snapshot: Option<AnalysisSnapshot>,
}

#[derive(Default)]
pub struct AppState {
    pub sessions: Mutex<HashMap<String, ImageSession>>,
    pub next_session_id: AtomicU64,
}
