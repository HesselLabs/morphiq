use thiserror::Error;

#[derive(Debug, Error)]
pub enum MorphiqError {
    #[error("The selected image could not be read: {0}")]
    Io(#[from] std::io::Error),
    #[error("The selected image could not be decoded. TIFF, PNG, JPEG, BMP, and WebP are supported: {0}")]
    Image(#[from] image::ImageError),
    #[error("No active image session was found. Open the image again.")]
    MissingSession,
    #[error("The selected ROI is too small or lies outside the image.")]
    InvalidRoi,
    #[error("The scale must be a finite value greater than zero.")]
    InvalidScale,
    #[error("The export could not be written: {0}")]
    Csv(#[from] csv::Error),
    #[error("The session file is invalid: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Analysis failed: {0}")]
    Analysis(String),
}

impl serde::Serialize for MorphiqError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, MorphiqError>;
