mod catalog;
mod commands;
mod iconify;
mod export_batch;
mod model;
mod render;
mod session;
mod storage;

use commands::*;
use model::IconDocument;
use std::sync::Mutex;

pub struct AppState { pub document: Mutex<IconDocument> }
impl Default for AppState {
    fn default() -> Self { Self { document: Mutex::new(IconDocument::starter()) } }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            get_document, update_document, render_preview, open_project, save_project,
            list_presets, list_assets, import_asset, export_file, app_info,
            export_batch::export_batch, catalog::list_glyphs, catalog::list_symbols,
            iconify::search_iconify_icons, iconify::import_iconify_icon, iconify::list_iconify_attributions,
            session::get_settings, session::set_settings,
            session::autosave_document, session::restore_autosave, session::clear_autosave,
            session::remember_project, session::list_recent_projects,
            session::save_user_preset, session::delete_user_preset, session::list_user_presets,
            session::list_components, session::save_component, session::delete_component,
            session::list_components, session::save_component, session::delete_component
        ])
        .run(tauri::generate_context!())
        .expect("error while running Icon Studio");
}