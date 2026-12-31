mod catalog;
mod asset_index;
mod geometry;
mod portable;
mod commands;
mod iconify;
mod svg_sanitizer;
mod export_batch;
mod model;
mod render;
mod session;
mod storage;

use commands::*;
use model::IconDocument;
use std::sync::Mutex;
use tauri::Manager;

pub struct AppState { pub document: Mutex<IconDocument> }
impl Default for AppState {
    fn default() -> Self { Self { document: Mutex::new(IconDocument::starter()) } }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Preserve local libraries and settings when upgrading from the previous bundle ID.
            if let Ok(target) = app.path().app_data_dir() {
                if let Some(parent) = target.parent() {
                    let old = parent.join("org.iconstudio.app");
                    let marker = target.join(".previous-studio-imported");
                    if old.is_dir() && !marker.exists() {
                        let result = (|| -> std::io::Result<()> {
                            std::fs::create_dir_all(&target)?;
                            for entry in walkdir::WalkDir::new(&old).follow_links(false) {
                                let entry = entry.map_err(std::io::Error::other)?;
                                let relative = entry.path().strip_prefix(&old).map_err(std::io::Error::other)?;
                                let destination = target.join(relative);
                                if entry.file_type().is_dir() { std::fs::create_dir_all(&destination)?; }
                                else if entry.file_type().is_file() && !destination.exists() {
                                    std::fs::copy(entry.path(), destination)?;
                                }
                            }
                            std::fs::write(marker, b"Imported previous studio data")
                        })();
                        if let Err(error) = result { eprintln!("Could not import previous studio data: {error}"); }
                    }
                }
            }
            Ok(())
        })
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            get_document, update_document, render_preview, render_document_preview, open_project, save_project,
            geometry::combine_shapes, portable::save_package, portable::open_package,
            portable::list_versions, portable::save_version, portable::load_version,
            list_presets, list_assets, set_asset_metadata, asset_thumbnail, import_asset, read_asset_text, delete_asset, export_file, list_fonts, list_font_weights, app_info,
            export_batch::export_batch, export_batch::cancel_export_batch, catalog::list_glyphs, catalog::list_symbols,
            iconify::search_iconify_icons, iconify::import_iconify_icon, iconify::list_iconify_attributions,
            session::get_settings, session::set_settings,
            session::autosave_document, session::restore_autosave, session::clear_autosave,
            session::remember_project, session::list_recent_projects,
            session::save_user_preset, session::delete_user_preset, session::list_user_presets,
            session::list_components, session::save_component, session::delete_component
        ])
        .run(tauri::generate_context!())
        .expect("error while running NorthPole Icon Studio");
}