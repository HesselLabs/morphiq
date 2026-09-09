use crate::models::{BackgroundCorrection, Roi};

pub(crate) fn box_blur_roi(
    values: &[f32],
    width: u32,
    height: u32,
    roi: Roi,
    radius: usize,
) -> Vec<f32> {
    if radius == 0 || values.is_empty() {
        return values.to_vec();
    }
    debug_assert_eq!(values.len(), width as usize * height as usize);
    let width = width as usize;
    let x_start = roi.x as usize;
    let x_end = roi.x.saturating_add(roi.width) as usize;
    let y_start = roi.y as usize;
    let y_end = roi.y.saturating_add(roi.height) as usize;
    let mut horizontal = vec![0.0_f32; values.len()];
    let mut output = vec![0.0_f32; values.len()];

    for y in y_start..y_end {
        let row = y * width;
        let mut sum = 0.0_f64;
        let initial_end = (x_start + radius).min(x_end - 1);
        for x in x_start..=initial_end {
            sum += f64::from(values[row + x]);
        }
        for x in x_start..x_end {
            let start = x.saturating_sub(radius).max(x_start);
            let end = (x + radius).min(x_end - 1);
            if x > x_start {
                let old_start = (x - 1).saturating_sub(radius).max(x_start);
                let old_end = (x - 1 + radius).min(x_end - 1);
                if start > old_start {
                    sum -= f64::from(values[row + old_start]);
                }
                if end > old_end {
                    sum += f64::from(values[row + end]);
                }
            }
            horizontal[row + x] = (sum / (end - start + 1) as f64) as f32;
        }
    }

    for x in x_start..x_end {
        let mut sum = 0.0_f64;
        let initial_end = (y_start + radius).min(y_end - 1);
        for y in y_start..=initial_end {
            sum += f64::from(horizontal[y * width + x]);
        }
        for y in y_start..y_end {
            let start = y.saturating_sub(radius).max(y_start);
            let end = (y + radius).min(y_end - 1);
            if y > y_start {
                let old_start = (y - 1).saturating_sub(radius).max(y_start);
                let old_end = (y - 1 + radius).min(y_end - 1);
                if start > old_start {
                    sum -= f64::from(horizontal[old_start * width + x]);
                }
                if end > old_end {
                    sum += f64::from(horizontal[end * width + x]);
                }
            }
            output[y * width + x] = (sum / (end - start + 1) as f64) as f32;
        }
    }
    output
}

fn box_blur(values: &[f32], width: u32, height: u32, radius: usize) -> Vec<f32> {
    box_blur_roi(
        values,
        width,
        height,
        Roi {
            x: 0,
            y: 0,
            width,
            height,
        },
        radius,
    )
}

pub fn preprocess(
    pixels: &[u16],
    width: u32,
    height: u32,
    smoothing: u8,
    background: BackgroundCorrection,
) -> Vec<u16> {
    let mut values: Vec<f32> = pixels
        .iter()
        .map(|value| f32::from(*value) / 65535.0)
        .collect();
    if smoothing > 0 {
        values = box_blur(&values, width, height, smoothing.min(5) as usize);
    }
    if background == BackgroundCorrection::Light {
        let radius = ((width.min(height) / 40).clamp(12, 48)) as usize;
        let background_image = box_blur(&values, width, height, radius);
        for (value, local_background) in values.iter_mut().zip(background_image) {
            *value = (*value - local_background + 0.5).clamp(0.0, 1.0);
        }
    }
    values
        .into_iter()
        .map(|value| (value * 65535.0).round() as u16)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::preprocess;
    use crate::models::BackgroundCorrection;

    #[test]
    fn zero_settings_preserve_pixels() {
        let pixels = vec![0, 1000, 32000, 65535];
        assert_eq!(
            preprocess(&pixels, 2, 2, 0, BackgroundCorrection::Off),
            pixels
        );
    }
}
