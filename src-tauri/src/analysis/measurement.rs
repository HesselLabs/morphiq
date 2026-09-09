use std::{collections::HashSet, f64::consts::PI};

use crate::{
    analysis::components::Component,
    models::{AnalysisConfig, BoundingBox, LengthUnit, ObjectMeasurement},
};

pub fn equivalent_diameter(area: f64) -> f64 {
    2.0 * (area / PI).sqrt()
}

pub fn display_scale(config: &AnalysisConfig) -> (f64, LengthUnit) {
    let calibration = &config.calibration;
    if calibration.confirmed {
        if let (Some(meters_per_pixel), Some(unit_meters)) = (
            calibration.meters_per_pixel,
            calibration.display_unit.meters(),
        ) {
            if meters_per_pixel.is_finite() && meters_per_pixel > 0.0 {
                return (meters_per_pixel / unit_meters, calibration.display_unit);
            }
        }
    }
    (1.0, LengthUnit::Px)
}

pub fn measure_components(
    components: &[Component],
    config: &AnalysisConfig,
    manual_exclusions: &HashSet<u32>,
) -> Vec<ObjectMeasurement> {
    let (scale, unit) = display_scale(config);
    let unit_symbol = unit.symbol();
    let area_unit = if unit == LengthUnit::Px {
        "px²".to_string()
    } else {
        format!("{unit_symbol}²")
    };

    components
        .iter()
        .map(|component| {
            let pixel_area = component.pixel_area as f64;
            let equivalent_diameter_px = equivalent_diameter(pixel_area);
            let diameter = equivalent_diameter_px * scale;
            let perimeter = component.perimeter_edges as f64 * scale;
            let physical_area = pixel_area * scale * scale;
            let perimeter_pixels = component.perimeter_edges as f64;
            let circularity = if perimeter_pixels > 0.0 {
                (4.0 * PI * pixel_area / (perimeter_pixels * perimeter_pixels)).clamp(0.0, 1.0)
            } else {
                0.0
            };
            let bbox_width_px = component.max_x - component.min_x + 1;
            let bbox_height_px = component.max_y - component.min_y + 1;
            let aspect_ratio = if bbox_height_px > 0 {
                f64::from(bbox_width_px.max(bbox_height_px))
                    / f64::from(bbox_width_px.min(bbox_height_px).max(1))
            } else {
                0.0
            };

            let exclusion_reason = if manual_exclusions.contains(&component.id) {
                Some("manual".to_string())
            } else if config.exclude_border && component.touches_border {
                Some("border".to_string())
            } else if config
                .min_diameter
                .is_some_and(|minimum| diameter < minimum)
            {
                Some("belowMinimum".to_string())
            } else if config
                .max_diameter
                .is_some_and(|maximum| diameter > maximum)
            {
                Some("aboveMaximum".to_string())
            } else if config
                .min_circularity
                .is_some_and(|minimum| circularity < minimum)
            {
                Some("belowCircularity".to_string())
            } else if config
                .max_aspect_ratio
                .is_some_and(|maximum| aspect_ratio > maximum)
            {
                Some("aboveAspectRatio".to_string())
            } else {
                None
            };

            ObjectMeasurement {
                id: component.id,
                pixel_area: component.pixel_area,
                area: physical_area,
                area_unit: area_unit.clone(),
                equivalent_diameter: diameter,
                diameter_unit: unit_symbol.to_string(),
                perimeter,
                circularity,
                bbox: BoundingBox {
                    x: component.min_x,
                    y: component.min_y,
                    width: bbox_width_px,
                    height: bbox_height_px,
                },
                bbox_width: f64::from(bbox_width_px) * scale,
                bbox_height: f64::from(bbox_height_px) * scale,
                aspect_ratio,
                centroid_x: component.sum_x / pixel_area,
                centroid_y: component.sum_y / pixel_area,
                touches_border: component.touches_border,
                excluded: exclusion_reason.is_some(),
                exclusion_reason,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::{collections::HashSet, f64::consts::PI};

    use super::{display_scale, equivalent_diameter, measure_components};
    use crate::{
        analysis::components::Component,
        models::{AnalysisConfig, Calibration, LengthUnit},
    };

    #[test]
    fn equivalent_diameter_matches_known_circle_area() {
        let area = PI * 50.0_f64.powi(2);
        assert!((equivalent_diameter(area) - 100.0).abs() < 1e-10);
    }

    #[test]
    fn converts_pixels_to_nm_um_and_area() {
        let mut config = AnalysisConfig {
            calibration: Calibration {
                meters_per_pixel: Some(8.0e-9),
                display_unit: LengthUnit::Nm,
                confirmed: true,
                source: "test".into(),
            },
            ..AnalysisConfig::default()
        };
        assert!((display_scale(&config).0 - 8.0).abs() < 1e-12);
        let component = Component {
            id: 1,
            pixel_area: 4,
            min_x: 0,
            min_y: 0,
            max_x: 1,
            max_y: 1,
            sum_x: 4.0,
            sum_y: 4.0,
            perimeter_edges: 8,
            touches_border: false,
        };
        let measurement =
            &measure_components(std::slice::from_ref(&component), &config, &HashSet::new())[0];
        assert!((measurement.area - 256.0).abs() < 1e-12);
        assert_eq!(measurement.area_unit, "nm²");

        config.calibration.display_unit = LengthUnit::Um;
        assert!((display_scale(&config).0 - 0.008).abs() < 1e-12);
        let measurement = &measure_components(&[component], &config, &HashSet::new())[0];
        assert!((measurement.area - 0.000256).abs() < 1e-12);
        assert_eq!(measurement.area_unit, "µm²");
    }

    #[test]
    fn excludes_components_below_minimum_circularity() {
        let compact = Component {
            id: 1,
            pixel_area: 9,
            min_x: 0,
            min_y: 0,
            max_x: 2,
            max_y: 2,
            sum_x: 13.5,
            sum_y: 13.5,
            perimeter_edges: 12,
            touches_border: false,
        };
        let elongated = Component {
            id: 2,
            pixel_area: 5,
            min_x: 0,
            min_y: 0,
            max_x: 4,
            max_y: 0,
            sum_x: 12.5,
            sum_y: 2.5,
            perimeter_edges: 12,
            touches_border: false,
        };
        let config = AnalysisConfig {
            min_circularity: Some(0.6),
            exclude_border: false,
            ..AnalysisConfig::default()
        };

        let measurements = measure_components(&[compact, elongated], &config, &HashSet::new());

        assert!(!measurements[0].excluded);
        assert_eq!(
            measurements[1].exclusion_reason.as_deref(),
            Some("belowCircularity")
        );
    }

    #[test]
    fn excludes_components_above_maximum_aspect_ratio() {
        let elongated = Component {
            id: 1,
            pixel_area: 5,
            min_x: 0,
            min_y: 0,
            max_x: 4,
            max_y: 0,
            sum_x: 12.5,
            sum_y: 2.5,
            perimeter_edges: 12,
            touches_border: false,
        };
        let config = AnalysisConfig {
            max_aspect_ratio: Some(2.0),
            exclude_border: false,
            ..AnalysisConfig::default()
        };

        let measurement = &measure_components(&[elongated], &config, &HashSet::new())[0];

        assert_eq!(measurement.aspect_ratio, 5.0);
        assert_eq!(
            measurement.exclusion_reason.as_deref(),
            Some("aboveAspectRatio")
        );
    }
}
