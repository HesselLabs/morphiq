use std::path::Path;

use crate::{error::Result, models::ObjectMeasurement, state::ImageSession};

pub fn export_measurements_csv(path: &Path, session: &ImageSession) -> Result<()> {
    let snapshot = session.snapshot.as_ref().ok_or_else(|| {
        crate::error::MorphiqError::Analysis("Run analysis before exporting CSV.".into())
    })?;
    let mut writer = csv::Writer::from_path(path)?;
    writer.write_record([
        "image_filename",
        "image_path",
        "analysis_target",
        "id",
        "pixel_area",
        "area",
        "area_unit",
        "equivalent_diameter",
        "diameter_unit",
        "perimeter",
        "circularity",
        "bbox_width",
        "bbox_height",
        "aspect_ratio",
        "centroid_x_px",
        "centroid_y_px",
        "touches_border",
        "excluded",
        "exclusion_reason",
        "pixel_scale_m_per_px",
        "scale_confirmed",
        "threshold_mode",
        "threshold_value_normalized",
        "adaptive_sensitivity",
        "foreground_mode",
        "smoothing",
        "background_correction",
        "opening",
        "closing",
        "min_diameter",
        "max_diameter",
        "min_circularity",
        "max_aspect_ratio",
        "exclude_border",
        "roi_x",
        "roi_y",
        "roi_width",
        "roi_height",
    ])?;
    for measurement in &snapshot.measurements {
        write_row(&mut writer, session, measurement)?;
    }
    writer.flush()?;
    Ok(())
}

fn debug_value<T: std::fmt::Debug>(value: T) -> String {
    format!("{value:?}")
}

fn write_row(
    writer: &mut csv::Writer<std::fs::File>,
    session: &ImageSession,
    item: &ObjectMeasurement,
) -> Result<()> {
    let config = &session.config;
    let roi = config.roi.unwrap_or(crate::models::Roi {
        x: 0,
        y: 0,
        width: session.info.width,
        height: session.info.height,
    });
    writer.write_record([
        session.info.filename.clone(),
        session.info.path.clone(),
        debug_value(config.target_type),
        item.id.to_string(),
        item.pixel_area.to_string(),
        item.area.to_string(),
        item.area_unit.clone(),
        item.equivalent_diameter.to_string(),
        item.diameter_unit.clone(),
        item.perimeter.to_string(),
        item.circularity.to_string(),
        item.bbox_width.to_string(),
        item.bbox_height.to_string(),
        item.aspect_ratio.to_string(),
        item.centroid_x.to_string(),
        item.centroid_y.to_string(),
        item.touches_border.to_string(),
        item.excluded.to_string(),
        item.exclusion_reason.clone().unwrap_or_default(),
        config
            .calibration
            .meters_per_pixel
            .map(|value| value.to_string())
            .unwrap_or_default(),
        config.calibration.confirmed.to_string(),
        debug_value(config.threshold_method),
        snapshot_threshold(session).to_string(),
        config.adaptive_sensitivity.to_string(),
        debug_value(config.foreground_mode),
        config.smoothing.to_string(),
        debug_value(config.background_correction),
        config.opening.to_string(),
        config.closing.to_string(),
        config
            .min_diameter
            .map(|v| v.to_string())
            .unwrap_or_default(),
        config
            .max_diameter
            .map(|v| v.to_string())
            .unwrap_or_default(),
        config
            .min_circularity
            .map(|v| v.to_string())
            .unwrap_or_default(),
        config
            .max_aspect_ratio
            .map(|v| v.to_string())
            .unwrap_or_default(),
        config.exclude_border.to_string(),
        roi.x.to_string(),
        roi.y.to_string(),
        roi.width.to_string(),
        roi.height.to_string(),
    ])?;
    Ok(())
}

fn snapshot_threshold(session: &ImageSession) -> f64 {
    session
        .snapshot
        .as_ref()
        .map(|snapshot| snapshot.applied_threshold)
        .unwrap_or(session.config.threshold_value)
}
