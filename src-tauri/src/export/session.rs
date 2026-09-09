use std::{fs, path::Path};

use crate::{error::Result, models::SessionFile, state::ImageSession};

pub fn save_session_file(path: &Path, session: &ImageSession) -> Result<()> {
    let mut exclusions: Vec<u32> = session.manual_exclusions.iter().copied().collect();
    exclusions.sort_unstable();
    let file = SessionFile {
        schema_version: 1,
        image_path: session.info.path.clone(),
        config: session.config.clone(),
        manual_exclusions: exclusions,
    };
    fs::write(path, serde_json::to_vec_pretty(&file)?)?;
    Ok(())
}

pub fn read_session_file(path: &Path) -> Result<SessionFile> {
    Ok(serde_json::from_slice(&fs::read(path)?)?)
}
