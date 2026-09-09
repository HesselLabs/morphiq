use std::io::Cursor;

use base64::{engine::general_purpose::STANDARD, Engine};
use image::{DynamicImage, ImageFormat, RgbaImage};

use crate::error::Result;

pub fn rgba_to_data_url(image: &RgbaImage) -> Result<String> {
    let mut bytes = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(image.clone()).write_to(&mut bytes, ImageFormat::Png)?;
    Ok(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(bytes.into_inner())
    ))
}

pub fn gray_to_data_url(width: u32, height: u32, pixels: Vec<u8>) -> Result<String> {
    let image = image::GrayImage::from_raw(width, height, pixels).ok_or_else(|| {
        crate::error::MorphiqError::Analysis("Could not create mask preview.".into())
    })?;
    let mut bytes = Cursor::new(Vec::new());
    DynamicImage::ImageLuma8(image).write_to(&mut bytes, ImageFormat::Png)?;
    Ok(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(bytes.into_inner())
    ))
}
