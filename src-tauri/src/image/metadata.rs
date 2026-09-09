use std::{fs, path::Path};

use crate::{
    error::Result,
    models::{CalibrationSuggestion, LengthUnit, Roi},
};

#[derive(Debug, Default)]
pub struct ParsedMetadata {
    pub calibration: Option<CalibrationSuggestion>,
    pub suggested_roi: Option<Roi>,
}

fn section_value<'a>(text: &'a str, section: &str, key: &str) -> Option<&'a str> {
    let mut current = "";
    for raw in text.lines() {
        let line = raw.trim_matches(['\r', '\0']);
        if line.starts_with('[') && line.ends_with(']') {
            current = line.trim_matches(['[', ']']);
            continue;
        }
        if current == section {
            if let Some((candidate, value)) = line.split_once('=') {
                if candidate == key {
                    return Some(value.trim());
                }
            }
        }
    }
    None
}

pub fn parse_microscopy_metadata(
    path: &Path,
    image_width: u32,
    image_height: u32,
) -> Result<ParsedMetadata> {
    let bytes = fs::read(path)?;
    let text = String::from_utf8_lossy(&bytes);

    let meters_per_pixel = section_value(&text, "Scan", "PixelWidth")
        .and_then(|value| value.parse::<f64>().ok())
        .filter(|value| value.is_finite() && *value > 0.0);

    let calibration = meters_per_pixel.map(|value| {
        let (display_value, display_unit) = if value < 1e-6 {
            (value / 1e-9, LengthUnit::Nm)
        } else if value < 1e-3 {
            (value / 1e-6, LengthUnit::Um)
        } else {
            (value / 1e-3, LengthUnit::Mm)
        };
        CalibrationSuggestion {
            meters_per_pixel: value,
            display_value,
            display_unit,
            source: "FEI Scan.PixelWidth".into(),
            requires_confirmation: true,
        }
    });

    let scan_width =
        section_value(&text, "Image", "ResolutionX").and_then(|value| value.parse::<u32>().ok());
    let scan_height =
        section_value(&text, "Image", "ResolutionY").and_then(|value| value.parse::<u32>().ok());
    let suggested_roi = match (scan_width, scan_height) {
        (Some(width), Some(height))
            if width > 0
                && height > 0
                && width <= image_width
                && height <= image_height
                && (width != image_width || height != image_height) =>
        {
            Some(Roi {
                x: 0,
                y: 0,
                width,
                height,
            })
        }
        _ => None,
    };

    Ok(ParsedMetadata {
        calibration,
        suggested_roi,
    })
}

#[cfg(test)]
mod tests {
    use super::section_value;

    #[test]
    fn reads_value_only_from_requested_section() {
        let text = "[Other]\nPixelWidth=2\n[Scan]\nPixelWidth=8.26823e-09\n";
        assert_eq!(
            section_value(text, "Scan", "PixelWidth"),
            Some("8.26823e-09")
        );
    }
}
