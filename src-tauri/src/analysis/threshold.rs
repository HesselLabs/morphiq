use crate::{
    analysis::preprocessing::box_blur_roi,
    models::{ForegroundMode, Roi},
};

pub fn otsu_threshold(pixels: &[u16], width: u32, roi: Roi) -> f64 {
    let mut histogram = [0_u64; 256];
    for y in roi.y..roi.y + roi.height {
        let row = y as usize * width as usize;
        for x in roi.x..roi.x + roi.width {
            let bin = (usize::from(pixels[row + x as usize]) * 255) / 65535;
            histogram[bin] += 1;
        }
    }

    let total: u64 = histogram.iter().sum();
    if total == 0 {
        return 0.5;
    }
    let sum_total: f64 = histogram
        .iter()
        .enumerate()
        .map(|(index, count)| index as f64 * *count as f64)
        .sum();
    let mut background_weight = 0_u64;
    let mut background_sum = 0.0_f64;
    let mut best_variance = -1.0_f64;
    let mut best_threshold = 127_usize;

    for (threshold, count) in histogram.iter().enumerate() {
        background_weight += count;
        if background_weight == 0 {
            continue;
        }
        let foreground_weight = total - background_weight;
        if foreground_weight == 0 {
            break;
        }
        background_sum += threshold as f64 * *count as f64;
        let background_mean = background_sum / background_weight as f64;
        let foreground_mean = (sum_total - background_sum) / foreground_weight as f64;
        let difference = background_mean - foreground_mean;
        let variance =
            background_weight as f64 * foreground_weight as f64 * difference * difference;
        if variance > best_variance {
            best_variance = variance;
            best_threshold = threshold;
        }
    }
    // Otsu selects a histogram bin. Return that bin's upper edge so values that
    // contributed to the selected dark-class bin are not lost when the 16-bit
    // source is thresholded again.
    (best_threshold + 1) as f64 / 256.0
}

pub fn make_mask(
    pixels: &[u16],
    width: u32,
    height: u32,
    roi: Roi,
    threshold: f64,
    mode: ForegroundMode,
) -> Vec<u8> {
    let cutoff = (threshold.clamp(0.0, 1.0) * 65535.0).round() as u16;
    let mut mask = vec![0_u8; width as usize * height as usize];
    for y in roi.y..roi.y + roi.height {
        let row = y as usize * width as usize;
        for x in roi.x..roi.x + roi.width {
            let value = pixels[row + x as usize];
            let is_target = match mode {
                ForegroundMode::Dark => value <= cutoff,
                ForegroundMode::Bright => value >= cutoff,
            };
            mask[row + x as usize] = u8::from(is_target);
        }
    }
    mask
}

/// Sauvola-style local thresholding for uneven or low-contrast backgrounds.
///
/// `sensitivity` is deliberately normalized for the UI: larger values retain
/// more locally contrasting pixels. Internally it maps to k=0.30..0.05 with a
/// normalized dynamic range R=0.5. The local radius scales with the ROI and is
/// bounded to keep both small and large microscopy images practical.
pub fn make_adaptive_mask(
    pixels: &[u16],
    width: u32,
    height: u32,
    roi: Roi,
    sensitivity: f64,
    mode: ForegroundMode,
) -> Vec<u8> {
    let radius = ((roi.width.min(roi.height) / 40).clamp(15, 64)) as usize;
    let values: Vec<f32> = pixels
        .iter()
        .map(|value| f32::from(*value) / 65535.0)
        .collect();
    let squared: Vec<f32> = values.iter().map(|value| value * value).collect();
    let local_mean = box_blur_roi(&values, width, height, roi, radius);
    let local_squared_mean = box_blur_roi(&squared, width, height, roi, radius);
    let k = (0.30 - 0.25 * sensitivity.clamp(0.0, 1.0)) as f32;
    let mut mask = vec![0_u8; pixels.len()];

    for y in roi.y..roi.y + roi.height {
        let row = y as usize * width as usize;
        for x in roi.x..roi.x + roi.width {
            let index = row + x as usize;
            let mean = local_mean[index];
            let variance = (local_squared_mean[index] - mean * mean).max(0.0);
            let deviation = variance.sqrt();
            let contrast_factor = 1.0 + k * (deviation / 0.5 - 1.0);
            let value = values[index];
            let is_target = match mode {
                ForegroundMode::Dark => value <= mean * contrast_factor,
                ForegroundMode::Bright => value >= 1.0 - (1.0 - mean) * contrast_factor,
            };
            mask[index] = u8::from(is_target);
        }
    }
    mask
}

/// Local z-score threshold for subtle microscopy contrast.
///
/// A pixel is selected when its difference from the local mean exceeds both a
/// sensitivity-controlled multiple of local standard deviation and a small
/// absolute floor. This prevents uniform regions from becoming foreground while
/// preserving faint features that the document-oriented Sauvola threshold can
/// miss. Higher UI sensitivity lowers the required z-score.
pub fn make_local_contrast_mask(
    pixels: &[u16],
    width: u32,
    height: u32,
    roi: Roi,
    sensitivity: f64,
    mode: ForegroundMode,
) -> Vec<u8> {
    let radius = ((roi.width.min(roi.height) / 40).clamp(15, 64)) as usize;
    let values: Vec<f32> = pixels
        .iter()
        .map(|value| f32::from(*value) / 65535.0)
        .collect();
    let squared: Vec<f32> = values.iter().map(|value| value * value).collect();
    let local_mean = box_blur_roi(&values, width, height, roi, radius);
    let local_squared_mean = box_blur_roi(&squared, width, height, roi, radius);
    let z_cutoff = (3.0 - 2.25 * sensitivity.clamp(0.0, 1.0)) as f32;
    let minimum_contrast = 0.75 / 255.0;
    let mut mask = vec![0_u8; pixels.len()];

    for y in roi.y..roi.y + roi.height {
        let row = y as usize * width as usize;
        for x in roi.x..roi.x + roi.width {
            let index = row + x as usize;
            let mean = local_mean[index];
            let variance = (local_squared_mean[index] - mean * mean).max(0.0);
            let required_contrast = (z_cutoff * variance.sqrt()).max(minimum_contrast);
            let contrast = match mode {
                ForegroundMode::Dark => mean - values[index],
                ForegroundMode::Bright => values[index] - mean,
            };
            mask[index] = u8::from(contrast >= required_contrast);
        }
    }
    mask
}

#[cfg(test)]
mod tests {
    use super::{make_adaptive_mask, make_local_contrast_mask, make_mask, otsu_threshold};
    use crate::models::{ForegroundMode, Roi};

    #[test]
    fn otsu_splits_simple_bimodal_image() {
        let pixels = vec![1000_u16; 8]
            .into_iter()
            .chain(vec![60000_u16; 8])
            .collect::<Vec<_>>();
        let roi = Roi {
            x: 0,
            y: 0,
            width: 4,
            height: 4,
        };
        let threshold = otsu_threshold(&pixels, 4, roi);
        let mask = make_mask(&pixels, 4, 4, roi, threshold, ForegroundMode::Dark);
        assert_eq!(
            mask.iter().map(|value| usize::from(*value)).sum::<usize>(),
            8
        );
    }

    #[test]
    fn adaptive_threshold_ignores_uniform_background_and_keeps_local_dark_target() {
        let width = 64_u32;
        let height = 48_u32;
        let mut pixels = vec![0_u16; width as usize * height as usize];
        for y in 0..height {
            for x in 0..width {
                let background = 26000_u32 + x * 320;
                pixels[y as usize * width as usize + x as usize] = background.min(60000) as u16;
            }
        }
        for y in 20..28 {
            for x in 28..36 {
                pixels[y as usize * width as usize + x as usize] = 12000;
            }
        }
        let roi = Roi {
            x: 0,
            y: 0,
            width,
            height,
        };
        let mask = make_adaptive_mask(&pixels, width, height, roi, 0.5, ForegroundMode::Dark);
        let selected = mask.iter().filter(|value| **value != 0).count();
        assert!((60..=80).contains(&selected));
        assert_eq!(mask[24 * width as usize + 32], 1);
        assert_eq!(mask[8 * width as usize + 8], 0);
    }

    #[test]
    fn local_contrast_detects_a_subtle_target_without_selecting_uniform_background() {
        let width = 64_u32;
        let height = 48_u32;
        let mut pixels = vec![36000_u16; width as usize * height as usize];
        for y in 19..29 {
            for x in 27..37 {
                pixels[y as usize * width as usize + x as usize] = 34500;
            }
        }
        let roi = Roi {
            x: 0,
            y: 0,
            width,
            height,
        };
        let mask = make_local_contrast_mask(&pixels, width, height, roi, 0.5, ForegroundMode::Dark);
        let selected = mask.iter().filter(|value| **value != 0).count();
        assert!((40..=100).contains(&selected));
        assert_eq!(mask[24 * width as usize + 32], 1);
        assert_eq!(mask[8 * width as usize + 8], 0);
    }
}
