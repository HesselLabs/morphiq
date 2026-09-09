mod analysis;
mod commands;
mod error;
mod export;
mod image;
mod models;
mod state;

use commands::{
    exclude_object, export_csv, export_overlay, export_report, get_measurements, open_image,
    open_session, restore_objects, save_session, select_object, update_analysis,
};
use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            open_image,
            update_analysis,
            get_measurements,
            select_object,
            exclude_object,
            restore_objects,
            export_csv,
            export_overlay,
            export_report,
            save_session,
            open_session,
        ])
        .run(tauri::generate_context!())
        .expect("Morphiq failed to start");
}
