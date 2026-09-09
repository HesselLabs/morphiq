use std::{collections::HashMap, time::Instant};

use image::Rgba;

use crate::{
    analysis::{
        components::connected_components,
        measurement::measure_components,
        morphology::cleanup,
        preprocessing::preprocess,
        statistics::calculate_statistics,
        threshold::{make_adaptive_mask, make_local_contrast_mask, make_mask, otsu_threshold},
    },
    error::{MorphiqError, Result},
    image::preview::{gray_to_data_url, rgba_to_data_url},
    models::{
        AnalysisConfig, AnalysisResult, BackgroundCorrection, ObjectMeasurement, Roi,
        ThresholdMethod,
    },
    state::{AnalysisSnapshot, ImageSession},
};

fn validate_roi(config: &AnalysisConfig, width: u32, height: u32) -> Result<Roi> {
    let roi = config.roi.unwrap_or(Roi {
        x: 0,
        y: 0,
        width,
        height,
    });
    if roi.width < 2
        || roi.height < 2
        || roi.x >= width
        || roi.y >= height
        || roi.x.saturating_add(roi.width) > width
        || roi.y.saturating_add(roi.height) > height
    {
        return Err(MorphiqError::InvalidRoi);
    }
    Ok(roi)
}

fn blend(base: &mut Rgba<u8>, color: [u8; 3], opacity: f32) {
    for channel in 0..3 {
        base[channel] = (f32::from(base[channel]) * (1.0 - opacity)
            + f32::from(color[channel]) * opacity)
            .round() as u8;
    }
}

pub fn render_overlay(session: &ImageSession) -> Result<String> {
    let snapshot = session
        .snapshot
        .as_ref()
        .ok_or_else(|| MorphiqError::Analysis("No analysis result is available.".into()))?;
    let width = session.info.width;
    let height = session.info.height;
    let preview_width = session.info.preview_width;
    let preview_height = session.info.preview_height;
    let mut overlay = session.preview_rgba.clone();
    let status: HashMap<u32, bool> = snapshot
        .measurements
        .iter()
        .map(|measurement| (measurement.id, measurement.excluded))
        .collect();

    for py in 0..preview_height {
        let sy = ((u64::from(py) * u64::from(height)) / u64::from(preview_height))
            .min(u64::from(height - 1)) as u32;
        for px in 0..preview_width {
            let sx = ((u64::from(px) * u64::from(width)) / u64::from(preview_width))
                .min(u64::from(width - 1)) as u32;
            let source_index = sy as usize * width as usize + sx as usize;
            let id = snapshot.labels[source_index];
            if id == 0 {
                continue;
            }
            let selected = session.selected_object == Some(id);
            let excluded = status.get(&id).copied().unwrap_or(false);
            let color = if selected {
                [227, 163, 58]
            } else if excluded {
                [216, 87, 77]
            } else {
                [97, 212, 228]
            };
            let pixel = overlay.get_pixel_mut(px, py);
            blend(pixel, color, if excluded { 0.05 } else { 0.09 });

            let boundary = sx == 0
                || sy == 0
                || sx + 1 >= width
                || sy + 1 >= height
                || snapshot.labels[source_index - usize::from(sx > 0)] != id
                || snapshot.labels[source_index + usize::from(sx + 1 < width)] != id
                || snapshot.labels[source_index - width as usize * usize::from(sy > 0)] != id
                || snapshot.labels[source_index + width as usize * usize::from(sy + 1 < height)]
                    != id;
            if boundary {
                *pixel = Rgba([color[0], color[1], color[2], 255]);
            }
        }
    }
    rgba_to_data_url(&overlay)
}

fn mask_preview(
    labels: &[u32],
    width: u32,
    height: u32,
    preview_width: u32,
    preview_height: u32,
) -> Result<String> {
    let mut pixels = vec![0_u8; preview_width as usize * preview_height as usize];
    for py in 0..preview_height {
        let sy = ((u64::from(py) * u64::from(height)) / u64::from(preview_height))
            .min(u64::from(height - 1)) as u32;
        for px in 0..preview_width {
            let sx = ((u64::from(px) * u64::from(width)) / u64::from(preview_width))
                .min(u64::from(width - 1)) as u32;
            if labels[sy as usize * width as usize + sx as usize] != 0 {
                pixels[py as usize * preview_width as usize + px as usize] = 255;
            }
        }
    }
    gray_to_data_url(preview_width, preview_height, pixels)
}

pub fn analyze_session(
    session: &mut ImageSession,
    mut config: AnalysisConfig,
) -> Result<AnalysisResult> {
    let started = Instant::now();
    let width = session.info.width;
    let height = session.info.height;
    let roi = validate_roi(&config, width, height)?;
    if config.calibration.confirmed {
        let scale = config
            .calibration
            .meters_per_pixel
            .ok_or(MorphiqError::InvalidScale)?;
        if !scale.is_finite() || scale <= 0.0 {
            return Err(MorphiqError::InvalidScale);
        }
    }
    config.threshold_value = config.threshold_value.clamp(0.0, 1.0);
    config.adaptive_sensitivity = config.adaptive_sensitivity.clamp(0.0, 1.0);
    if matches!(
        config.threshold_method,
        ThresholdMethod::Adaptive | ThresholdMethod::LocalContrast
    ) {
        config.background_correction = BackgroundCorrection::Off;
    }
    config.smoothing = config.smoothing.min(5);
    config.opening = config.opening.min(3);
    config.closing = config.closing.min(3);
    config.min_circularity = config
        .min_circularity
        .filter(|value| value.is_finite())
        .map(|value| value.clamp(0.0, 1.0));
    config.max_aspect_ratio = config
        .max_aspect_ratio
        .filter(|value| value.is_finite() && *value >= 1.0);

    let processed = preprocess(
        &session.grayscale,
        width,
        height,
        config.smoothing,
        config.background_correction,
    );
    let (applied_threshold, mask) = match config.threshold_method {
        ThresholdMethod::Otsu => {
            let threshold = otsu_threshold(&processed, width, roi);
            (
                threshold,
                make_mask(
                    &processed,
                    width,
                    height,
                    roi,
                    threshold,
                    config.foreground_mode,
                ),
            )
        }
        ThresholdMethod::Adaptive => (
            config.adaptive_sensitivity,
            make_adaptive_mask(
                &processed,
                width,
                height,
                roi,
                config.adaptive_sensitivity,
                config.foreground_mode,
            ),
        ),
        ThresholdMethod::LocalContrast => (
            config.adaptive_sensitivity,
            make_local_contrast_mask(
                &processed,
                width,
                height,
                roi,
                config.adaptive_sensitivity,
                config.foreground_mode,
            ),
        ),
        ThresholdMethod::Manual => (
            config.threshold_value,
            make_mask(
                &processed,
                width,
                height,
                roi,
                config.threshold_value,
                config.foreground_mode,
            ),
        ),
    };
    let mask = cleanup(mask, width, height, roi, config.opening, config.closing);
    let (labels, components) = connected_components(&mask, width, height, roi);
    let measurements = measure_components(&components, &config, &session.manual_exclusions);
    let statistics =
        calculate_statistics(&measurements, u64::from(roi.width) * u64::from(roi.height));
    let mask_data_url = mask_preview(
        &labels,
        width,
        height,
        session.info.preview_width,
        session.info.preview_height,
    )?;

    session.config = config.clone();
    session.snapshot = Some(AnalysisSnapshot {
        labels,
        measurements: measurements.clone(),
        applied_threshold,
    });
    let overlay_data_url = render_overlay(session)?;

    Ok(AnalysisResult {
        config,
        applied_threshold,
        mask_data_url,
        overlay_data_url,
        measurements,
        statistics,
        processing_ms: started.elapsed().as_millis(),
    })
}

pub fn measurement_at(session: &ImageSession, x: u32, y: u32) -> Option<ObjectMeasurement> {
    if x >= session.info.width || y >= session.info.height {
        return None;
    }
    let snapshot = session.snapshot.as_ref()?;
    let id = snapshot.labels[y as usize * session.info.width as usize + x as usize];
    snapshot
        .measurements
        .iter()
        .find(|measurement| measurement.id == id)
        .cloned()
}
