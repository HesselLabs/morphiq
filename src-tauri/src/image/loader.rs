use std::{
    path::{Path, PathBuf},
    sync::atomic::Ordering,
};

use image::{imageops::FilterType, DynamicImage, GenericImageView, ImageReader};

use crate::{
    error::{MorphiqError, Result},
    image::{metadata::parse_microscopy_metadata, preview::rgba_to_data_url},
    models::{AnalysisConfig, Calibration, ImageInfo, OpenImageResponse},
    state::{AppState, ImageSession},
};

const MAX_PREVIEW_EDGE: u32 = 1800;

fn grayscale_u16(image: &DynamicImage) -> Vec<u16> {
    match image {
        DynamicImage::ImageLuma8(gray) => gray.pixels().map(|p| u16::from(p[0]) * 257).collect(),
        DynamicImage::ImageLumaA8(gray) => gray.pixels().map(|p| u16::from(p[0]) * 257).collect(),
        DynamicImage::ImageLuma16(gray) => gray.pixels().map(|p| p[0]).collect(),
        DynamicImage::ImageLumaA16(gray) => gray.pixels().map(|p| p[0]).collect(),
        _ => image
            .to_rgb16()
            .pixels()
            .map(|p| {
                let value =
                    0.2126 * f64::from(p[0]) + 0.7152 * f64::from(p[1]) + 0.0722 * f64::from(p[2]);
                value.round().clamp(0.0, 65535.0) as u16
            })
            .collect(),
    }
}

fn bit_depth(image: &DynamicImage) -> u8 {
    match image {
        DynamicImage::ImageLuma16(_)
        | DynamicImage::ImageLumaA16(_)
        | DynamicImage::ImageRgb16(_)
        | DynamicImage::ImageRgba16(_) => 16,
        _ => 8,
    }
}

pub fn open_image_session(path: String, state: &AppState) -> Result<OpenImageResponse> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.is_file() {
        return Err(MorphiqError::Analysis(
            "The selected image file does not exist.".into(),
        ));
    }

    let decoded = ImageReader::open(&path_buf)?
        .with_guessed_format()?
        .decode()?;
    let (width, height) = decoded.dimensions();
    if width == 0 || height == 0 {
        return Err(MorphiqError::Analysis(
            "The selected image has zero width or height.".into(),
        ));
    }

    let color = decoded.color();
    let depth = bit_depth(&decoded);
    let channels = color.channel_count();
    let metadata = parse_microscopy_metadata(Path::new(&path), width, height)?;
    let original_rgba = decoded.to_rgba8();
    let grayscale = grayscale_u16(&decoded);

    let scale = (MAX_PREVIEW_EDGE as f64 / f64::from(width.max(height))).min(1.0);
    let preview_width = (f64::from(width) * scale).round().max(1.0) as u32;
    let preview_height = (f64::from(height) * scale).round().max(1.0) as u32;
    let preview_rgba = image::imageops::resize(
        &original_rgba,
        preview_width,
        preview_height,
        FilterType::Triangle,
    );
    let preview_data_url = rgba_to_data_url(&preview_rgba)?;

    let filename = path_buf
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("image")
        .to_string();
    let info = ImageInfo {
        filename,
        path: path.clone(),
        width,
        height,
        bit_depth: depth,
        channels,
        color_model: format!("{color:?}"),
        preview_width,
        preview_height,
        suggested_roi: metadata.suggested_roi,
        metadata_calibration: metadata.calibration.clone(),
    };

    let mut config = AnalysisConfig {
        roi: metadata.suggested_roi,
        ..AnalysisConfig::default()
    };
    if let Some(suggestion) = metadata.calibration {
        config.calibration = Calibration {
            meters_per_pixel: Some(suggestion.meters_per_pixel),
            display_unit: suggestion.display_unit,
            confirmed: false,
            source: suggestion.source,
        };
    }

    let numeric_id = state.next_session_id.fetch_add(1, Ordering::Relaxed) + 1;
    let session_id = format!("image-{numeric_id}");
    let session = ImageSession {
        info: info.clone(),
        original_rgba,
        grayscale,
        preview_rgba,
        config: config.clone(),
        manual_exclusions: Default::default(),
        selected_object: None,
        snapshot: None,
    };
    state
        .sessions
        .lock()
        .map_err(|_| MorphiqError::Analysis("Image-session state is unavailable.".into()))?
        .insert(session_id.clone(), session);

    Ok(OpenImageResponse {
        session_id,
        image: info,
        preview_data_url,
        config,
    })
}

#[cfg(test)]
mod tests {
    use std::{fs, path::PathBuf};

    use image::{ImageBuffer, ImageFormat, Luma};

    use super::open_image_session;
    use crate::{
        analysis::engine::analyze_session,
        models::{AnalysisTarget, LengthUnit, ThresholdMethod},
        state::AppState,
    };

    fn reference_path(name: &str) -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("..")
            .join("260824")
            .join(name)
    }

    #[test]
    fn opens_and_analyzes_reference_sem_tiffs_without_modifying_them() {
        let primary = reference_path("KP0128-548R-5000x_3.5kv_S3.0_003.tif");
        if !primary.exists() {
            eprintln!("reference directory not present; skipping local-reference assertion");
            return;
        }
        let state = AppState::default();
        let opened = open_image_session(primary.to_string_lossy().into_owned(), &state).unwrap();
        assert_eq!((opened.image.width, opened.image.height), (1536, 1094));
        assert_eq!(opened.image.bit_depth, 8);
        assert_eq!(opened.image.suggested_roi.unwrap().height, 1024);
        let suggestion = opened.image.metadata_calibration.unwrap();
        assert!((suggestion.meters_per_pixel - 1.65365e-8).abs() < 1e-14);

        let mut sessions = state.sessions.lock().unwrap();
        let session = sessions.get_mut(&opened.session_id).unwrap();
        let mut config = opened.config;
        config.target_type = AnalysisTarget::Pore;
        config.calibration.confirmed = true;
        config.calibration.display_unit = LengthUnit::Um;
        config.min_diameter = Some(0.05);
        config.opening = 1;
        let result = analyze_session(session, config).unwrap();
        assert!(result.statistics.objects > 0);
        assert_eq!(result.statistics.diameter_unit, "µm");
        assert!(result.mask_data_url.starts_with("data:image/png;base64,"));
        assert!(result
            .overlay_data_url
            .starts_with("data:image/png;base64,"));
        drop(sessions);

        for (name, expected) in [
            ("KP8128-MT25-10000x_3.5kv_S3.0_002.tif", (3072, 2188)),
            ("KP0128-548R-5000x_3.5kv_S3.0_004.tif", (1536, 1094)),
        ] {
            let response =
                open_image_session(reference_path(name).to_string_lossy().into_owned(), &state)
                    .unwrap();
            assert_eq!((response.image.width, response.image.height), expected);
        }
    }

    #[test]
    fn preserves_synthetic_16_bit_grayscale_for_analysis() {
        let file = tempfile::Builder::new().suffix(".tiff").tempfile().unwrap();
        let pixels = vec![0_u16, 1024, 32768, 65535];
        let image: ImageBuffer<Luma<u16>, Vec<u16>> =
            ImageBuffer::from_raw(2, 2, pixels.clone()).unwrap();
        image
            .save_with_format(file.path(), ImageFormat::Tiff)
            .unwrap();
        let state = AppState::default();
        let opened =
            open_image_session(file.path().to_string_lossy().into_owned(), &state).unwrap();
        assert_eq!(opened.image.bit_depth, 16);
        assert_eq!(opened.image.channels, 1);
        let sessions = state.sessions.lock().unwrap();
        assert_eq!(sessions[&opened.session_id].grayscale, pixels);
    }

    #[test]
    fn adaptive_threshold_reduces_real_low_contrast_fragmentation() {
        let path = reference_path("EC348R_3kv_10000x_S3.0_006.tif");
        if !path.exists() {
            eprintln!("reference directory not present; skipping local-reference assertion");
            return;
        }
        let state = AppState::default();
        let opened = open_image_session(path.to_string_lossy().into_owned(), &state).unwrap();
        let mut sessions = state.sessions.lock().unwrap();
        let session = sessions.get_mut(&opened.session_id).unwrap();

        let global = analyze_session(session, opened.config.clone()).unwrap();
        let mut adaptive_config = opened.config;
        adaptive_config.threshold_method = ThresholdMethod::Adaptive;
        adaptive_config.adaptive_sensitivity = 0.5;
        let adaptive = analyze_session(session, adaptive_config).unwrap();

        assert!(global.statistics.objects > 2_000);
        assert!(adaptive.statistics.objects > 50);
        assert!(adaptive.statistics.objects < global.statistics.objects / 4);
    }

    #[test]
    fn local_contrast_keeps_low_contrast_reference_results_inspectable() {
        let path = reference_path("KP8128-MT25-10000x_3.5kv_S3.0_002.tif");
        if !path.exists() {
            eprintln!("reference directory not present; skipping local-reference assertion");
            return;
        }
        let state = AppState::default();
        let opened = open_image_session(path.to_string_lossy().into_owned(), &state).unwrap();
        let mut sessions = state.sessions.lock().unwrap();
        let session = sessions.get_mut(&opened.session_id).unwrap();

        let global = analyze_session(session, opened.config.clone()).unwrap();
        let mut local_config = opened.config;
        local_config.threshold_method = ThresholdMethod::LocalContrast;
        local_config.adaptive_sensitivity = 0.5;
        local_config.opening = 1;
        let local = analyze_session(session, local_config).unwrap();

        assert!(global.statistics.objects > 20_000);
        assert!((100..2_000).contains(&local.statistics.objects));
        assert!((0.2..3.0).contains(&local.statistics.area_fraction_percent));
        assert!(local.statistics.median.is_some_and(|value| value > 3.0));
    }

    #[test]
    fn local_contrast_analyzes_every_reference_tiff() {
        let directory = reference_path("");
        if !directory.is_dir() {
            eprintln!("reference directory not present; skipping local-reference assertion");
            return;
        }
        let mut paths: Vec<PathBuf> = fs::read_dir(directory)
            .unwrap()
            .filter_map(|entry| entry.ok().map(|item| item.path()))
            .filter(|path| {
                matches!(
                    path.extension().and_then(|extension| extension.to_str()),
                    Some("tif" | "tiff")
                )
            })
            .collect();
        paths.sort();
        assert_eq!(paths.len(), 28, "the checked reference set changed");

        let state = AppState::default();
        for path in paths {
            let opened = open_image_session(path.to_string_lossy().into_owned(), &state).unwrap();
            let mut sessions = state.sessions.lock().unwrap();
            let session = sessions.get_mut(&opened.session_id).unwrap();
            let mut config = opened.config;
            config.threshold_method = ThresholdMethod::LocalContrast;
            config.opening = 1;
            let result = analyze_session(session, config).unwrap();
            assert!(result.statistics.objects > 0, "{}", path.display());
            assert!(result.mask_data_url.starts_with("data:image/png;base64,"));
            assert!(result
                .overlay_data_url
                .starts_with("data:image/png;base64,"));
        }
    }
}
