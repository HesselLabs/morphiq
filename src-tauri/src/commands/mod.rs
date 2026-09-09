use std::{collections::HashSet, path::PathBuf};

use tauri::State;

use crate::{
    analysis::engine::{analyze_session, measurement_at, render_overlay},
    error::{MorphiqError, Result},
    export::{
        csv_export::export_measurements_csv,
        overlay_export::export_overlay_png,
        report::{export_report as write_report, prepare_report},
        session::{read_session_file, save_session_file},
    },
    image::loader::open_image_session,
    models::{
        AnalysisConfig, AnalysisResult, ObjectMeasurement, ObjectSelectionResponse,
        OpenImageResponse, OpenSessionResponse, ReportFormat,
    },
    state::AppState,
};

fn lock_sessions(
    state: &AppState,
) -> Result<std::sync::MutexGuard<'_, std::collections::HashMap<String, crate::state::ImageSession>>>
{
    state
        .sessions
        .lock()
        .map_err(|_| MorphiqError::Analysis("Image-session state is unavailable.".into()))
}

#[tauri::command]
pub fn open_image(path: String, state: State<'_, AppState>) -> Result<OpenImageResponse> {
    open_image_session(path, &state)
}

#[tauri::command]
pub fn update_analysis(
    session_id: String,
    config: AnalysisConfig,
    state: State<'_, AppState>,
) -> Result<AnalysisResult> {
    let mut sessions = lock_sessions(&state)?;
    let session = sessions
        .get_mut(&session_id)
        .ok_or(MorphiqError::MissingSession)?;
    analyze_session(session, config)
}

#[tauri::command]
pub fn get_measurements(
    session_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<ObjectMeasurement>> {
    let sessions = lock_sessions(&state)?;
    let session = sessions
        .get(&session_id)
        .ok_or(MorphiqError::MissingSession)?;
    Ok(session
        .snapshot
        .as_ref()
        .map(|snapshot| snapshot.measurements.clone())
        .unwrap_or_default())
}

#[tauri::command]
pub fn select_object(
    session_id: String,
    x: u32,
    y: u32,
    state: State<'_, AppState>,
) -> Result<ObjectSelectionResponse> {
    let mut sessions = lock_sessions(&state)?;
    let session = sessions
        .get_mut(&session_id)
        .ok_or(MorphiqError::MissingSession)?;
    let measurement = measurement_at(session, x, y);
    session.selected_object = measurement.as_ref().map(|item| item.id);
    let overlay_data_url = render_overlay(session)?;
    Ok(ObjectSelectionResponse {
        measurement,
        overlay_data_url,
    })
}

#[tauri::command]
pub fn exclude_object(
    session_id: String,
    object_id: u32,
    excluded: bool,
    state: State<'_, AppState>,
) -> Result<AnalysisResult> {
    let mut sessions = lock_sessions(&state)?;
    let session = sessions
        .get_mut(&session_id)
        .ok_or(MorphiqError::MissingSession)?;
    if excluded {
        session.manual_exclusions.insert(object_id);
    } else {
        session.manual_exclusions.remove(&object_id);
    }
    session.selected_object = Some(object_id);
    analyze_session(session, session.config.clone())
}

#[tauri::command]
pub fn restore_objects(session_id: String, state: State<'_, AppState>) -> Result<AnalysisResult> {
    let mut sessions = lock_sessions(&state)?;
    let session = sessions
        .get_mut(&session_id)
        .ok_or(MorphiqError::MissingSession)?;
    session.manual_exclusions.clear();
    session.selected_object = None;
    analyze_session(session, session.config.clone())
}

#[tauri::command]
pub fn export_csv(session_id: String, path: String, state: State<'_, AppState>) -> Result<()> {
    let sessions = lock_sessions(&state)?;
    let session = sessions
        .get(&session_id)
        .ok_or(MorphiqError::MissingSession)?;
    export_measurements_csv(&PathBuf::from(path), session)
}

#[tauri::command]
pub fn export_overlay(
    session_id: String,
    path: String,
    show_contours: bool,
    show_ids: bool,
    state: State<'_, AppState>,
) -> Result<()> {
    let sessions = lock_sessions(&state)?;
    let session = sessions
        .get(&session_id)
        .ok_or(MorphiqError::MissingSession)?;
    export_overlay_png(&PathBuf::from(path), session, show_contours, show_ids)
}

#[tauri::command]
pub fn export_report(
    session_id: String,
    path: String,
    format: ReportFormat,
    locale: String,
    state: State<'_, AppState>,
) -> Result<()> {
    let report = {
        let sessions = lock_sessions(&state)?;
        let session = sessions
            .get(&session_id)
            .ok_or(MorphiqError::MissingSession)?;
        prepare_report(session)?
    };
    write_report(&PathBuf::from(path), &report, format, &locale)
}

#[tauri::command]
pub fn save_session(session_id: String, path: String, state: State<'_, AppState>) -> Result<()> {
    let sessions = lock_sessions(&state)?;
    let session = sessions
        .get(&session_id)
        .ok_or(MorphiqError::MissingSession)?;
    save_session_file(&PathBuf::from(path), session)
}

#[tauri::command]
pub fn open_session(path: String, state: State<'_, AppState>) -> Result<OpenSessionResponse> {
    let file = read_session_file(&PathBuf::from(path))?;
    if file.schema_version != 1 {
        return Err(MorphiqError::Analysis(
            "This session file uses an unsupported schema version.".into(),
        ));
    }
    let opened = open_image_session(file.image_path, &state)?;
    let analysis = {
        let mut sessions = lock_sessions(&state)?;
        let session = sessions
            .get_mut(&opened.session_id)
            .ok_or(MorphiqError::MissingSession)?;
        session.manual_exclusions = file.manual_exclusions.into_iter().collect::<HashSet<_>>();
        analyze_session(session, file.config)?
    };
    Ok(OpenSessionResponse { opened, analysis })
}
