use std::{collections::HashMap, path::Path};

use image::{ImageFormat, Rgba, RgbaImage};

use crate::{error::Result, state::ImageSession};

const CYAN: Rgba<u8> = Rgba([97, 212, 228, 255]);
const RED: Rgba<u8> = Rgba([216, 87, 77, 255]);

const DIGITS: [[u8; 5]; 10] = [
    [0b111, 0b101, 0b101, 0b101, 0b111],
    [0b010, 0b110, 0b010, 0b010, 0b111],
    [0b111, 0b001, 0b111, 0b100, 0b111],
    [0b111, 0b001, 0b111, 0b001, 0b111],
    [0b101, 0b101, 0b111, 0b001, 0b001],
    [0b111, 0b100, 0b111, 0b001, 0b111],
    [0b111, 0b100, 0b111, 0b101, 0b111],
    [0b111, 0b001, 0b010, 0b010, 0b010],
    [0b111, 0b101, 0b111, 0b101, 0b111],
    [0b111, 0b101, 0b111, 0b001, 0b111],
];

fn draw_id(image: &mut image::RgbaImage, id: u32, x: i32, y: i32, color: Rgba<u8>) {
    let text = id.to_string();
    let scale = 2_i32;
    for (digit_index, character) in text.chars().enumerate() {
        let Some(digit) = character.to_digit(10) else {
            continue;
        };
        for (row, bits) in DIGITS[digit as usize].iter().enumerate() {
            for column in 0..3 {
                if bits & (1 << (2 - column)) == 0 {
                    continue;
                }
                for sy in 0..scale {
                    for sx in 0..scale {
                        let px = x + digit_index as i32 * 8 + column * scale + sx;
                        let py = y + row as i32 * scale + sy;
                        if px >= 0
                            && py >= 0
                            && px < image.width() as i32
                            && py < image.height() as i32
                        {
                            image.put_pixel(px as u32, py as u32, color);
                        }
                    }
                }
            }
        }
    }
}

pub fn render_overlay_image(
    session: &ImageSession,
    show_contours: bool,
    show_ids: bool,
) -> Result<RgbaImage> {
    render_overlay_image_with_contour_radius(session, show_contours, show_ids, 0)
}

pub fn render_overlay_image_with_contour_radius(
    session: &ImageSession,
    show_contours: bool,
    show_ids: bool,
    contour_radius: u32,
) -> Result<RgbaImage> {
    let snapshot = session.snapshot.as_ref().ok_or_else(|| {
        crate::error::MorphiqError::Analysis("Run analysis before exporting an overlay.".into())
    })?;
    let width = session.info.width;
    let height = session.info.height;
    let mut output = session.original_rgba.clone();
    let status: HashMap<u32, bool> = snapshot
        .measurements
        .iter()
        .map(|measurement| (measurement.id, measurement.excluded))
        .collect();

    if show_contours {
        for y in 0..height {
            for x in 0..width {
                let index = y as usize * width as usize + x as usize;
                let id = snapshot.labels[index];
                if id == 0 {
                    continue;
                }
                let boundary = x == 0
                    || y == 0
                    || x + 1 >= width
                    || y + 1 >= height
                    || snapshot.labels[index - usize::from(x > 0)] != id
                    || snapshot.labels[index + usize::from(x + 1 < width)] != id
                    || snapshot.labels[index - width as usize * usize::from(y > 0)] != id
                    || snapshot.labels[index + width as usize * usize::from(y + 1 < height)] != id;
                if boundary {
                    paint_contour_pixel(
                        &mut output,
                        x,
                        y,
                        if status.get(&id).copied().unwrap_or(false) {
                            RED
                        } else {
                            CYAN
                        },
                        contour_radius,
                    );
                }
            }
        }
    }

    if show_ids {
        for measurement in &snapshot.measurements {
            let color = if measurement.excluded { RED } else { CYAN };
            draw_id(
                &mut output,
                measurement.id,
                measurement.centroid_x.round() as i32 + 4,
                measurement.centroid_y.round() as i32 - 5,
                color,
            );
        }
    }

    Ok(output)
}

fn paint_contour_pixel(image: &mut RgbaImage, x: u32, y: u32, color: Rgba<u8>, radius: u32) {
    let radius = radius.min(4) as i32;
    for offset_y in -radius..=radius {
        for offset_x in -radius..=radius {
            let pixel_x = x as i32 + offset_x;
            let pixel_y = y as i32 + offset_y;
            if pixel_x >= 0
                && pixel_y >= 0
                && pixel_x < image.width() as i32
                && pixel_y < image.height() as i32
            {
                image.put_pixel(pixel_x as u32, pixel_y as u32, color);
            }
        }
    }
}

pub fn export_overlay_png(
    path: &Path,
    session: &ImageSession,
    show_contours: bool,
    show_ids: bool,
) -> Result<()> {
    let output = render_overlay_image(session, show_contours, show_ids)?;
    output.save_with_format(path, ImageFormat::Png)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use image::{Rgba, RgbaImage};

    use super::paint_contour_pixel;

    #[test]
    fn report_contour_radius_produces_a_continuous_three_pixel_stroke() {
        let background = Rgba([0, 0, 0, 255]);
        let color = Rgba([97, 212, 228, 255]);
        let mut image = RgbaImage::from_pixel(7, 7, background);
        paint_contour_pixel(&mut image, 3, 3, color, 1);

        for y in 2..=4 {
            for x in 2..=4 {
                assert_eq!(*image.get_pixel(x, y), color);
            }
        }
        assert_eq!(*image.get_pixel(1, 3), background);
    }
}
