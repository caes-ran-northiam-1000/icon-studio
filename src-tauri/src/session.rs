use crate::{model::{Group, IconDocument, Layer}, storage, AppState};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{collections::HashSet, fs, io::Read, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager, State};

const MAX_SETTINGS_BYTES: usize = 256 * 1024;
const MAX_RECENT_PROJECTS: usize = 20;

fn validate_settings(settings: &Value) -> Result<(), String> {
    if !settings.is_object() { return Err("Settings must be a JSON object".into()); }
    let bytes = serde_json::to_vec(settings).map_err(|error| error.to_string())?;
    if bytes.len() > MAX_SETTINGS_BYTES {
        return Err("Settings cannot exceed 256 KB".into());
    }
    Ok(())
}

fn data_root(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}
fn write_json(path: &Path, value: &Value) -> Result<(), String> {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let bytes = serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    use std::io::Write;
    temporary.write_all(&bytes).map_err(|e| e.to_string())?;
    temporary.as_file().sync_all().map_err(|e| e.to_string())?;
    temporary.persist(path).map_err(|e| e.error.to_string())?;
    Ok(())
}
fn read_json(path: &Path, fallback: Value) -> Value {
    fs::read(path).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or(fallback)
}

fn read_settings(path: &Path) -> Result<Value, String> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(json!({})),
        Err(error) => return Err(format!("Could not read application settings: {error}")),
    };
    let mut bytes = Vec::with_capacity(MAX_SETTINGS_BYTES.min(16 * 1024));
    file.take((MAX_SETTINGS_BYTES + 1) as u64).read_to_end(&mut bytes)
        .map_err(|error| format!("Could not read application settings: {error}"))?;
    if bytes.len() > MAX_SETTINGS_BYTES {
        return Err("Application settings exceed the 256 KB safety limit; the original file was left untouched".into());
    }
    let settings: Value = serde_json::from_slice(&bytes)
        .map_err(|error| format!("Application settings are invalid and were left untouched: {error}"))?;
    validate_settings(&settings)?;
    Ok(settings)
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<Value, String> {
    read_settings(&data_root(&app)?.join("settings.json"))
}

#[tauri::command]
pub fn set_settings(settings: Value, app: AppHandle) -> Result<(), String> {
    validate_settings(&settings)?;
    write_json(&data_root(&app)?.join("settings.json"), &settings)
}

#[tauri::command]
pub fn autosave_document(document: IconDocument, app: AppHandle) -> Result<String, String> {
    document.validate().map_err(|e| e.to_string())?;
    let path = data_root(&app)?.join("autosave").join("recovery.icstudio");
    storage::save_project(&path, &document).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn restore_autosave(app: AppHandle, state: State<'_, AppState>) -> Result<Option<IconDocument>, String> {
    let path = data_root(&app)?.join("autosave").join("recovery.icstudio");
    if !path.is_file() { return Ok(None); }
    let doc = storage::load_project(&path).map_err(|e| e.to_string())?;
    *state.document.lock().map_err(|_| "Document state unavailable")? = doc.clone();
    Ok(Some(doc))
}

#[tauri::command]
pub fn clear_autosave(app: AppHandle) -> Result<(), String> {
    let path = data_root(&app)?.join("autosave").join("recovery.icstudio");
    if path.exists() { fs::remove_file(path).map_err(|e| e.to_string())?; }
    Ok(())
}

fn normalize_recent_projects(paths: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut normalized = Vec::new();
    for path in paths {
        let Ok(canonical) = Path::new(&path).canonicalize() else { continue; };
        if !canonical.is_file() || canonical.extension().and_then(|value| value.to_str()) != Some("icstudio") { continue; }
        let value = canonical.to_string_lossy().into_owned();
        if seen.insert(value.clone()) {
            normalized.push(value);
            if normalized.len() == MAX_RECENT_PROJECTS { break; }
        }
    }
    normalized
}

#[tauri::command]
pub fn remember_project(path: String, app: AppHandle) -> Result<Vec<String>, String> {
    let canonical = Path::new(&path).canonicalize()
        .map_err(|error| format!("Cannot add a project that is not available: {error}"))?;
    if !canonical.is_file() || canonical.extension().and_then(|value| value.to_str()) != Some("icstudio") {
        return Err("Recent projects must refer to an existing .icstudio project file".into());
    }
    let path = canonical.to_string_lossy().into_owned();
    let file = data_root(&app)?.join("recent.json");
    let current = read_json(&file, json!([]));
    let mut paths = vec![path];
    paths.extend(current.as_array().into_iter().flatten()
        .filter_map(|value| value.as_str().map(str::to_owned)));
    let items = normalize_recent_projects(paths);
    let value = serde_json::to_value(&items).map_err(|error| error.to_string())?;
    write_json(&file, &value)?;
    Ok(items)
}

#[tauri::command]
pub fn list_recent_projects(app: AppHandle) -> Result<Vec<String>, String> {
    let file = data_root(&app)?.join("recent.json");
    let current = read_json(&file, json!([]));
    let paths = current.as_array().into_iter().flatten()
        .filter_map(|value| value.as_str().map(str::to_owned));
    let items = normalize_recent_projects(paths);
    let value = serde_json::to_value(&items).map_err(|error| error.to_string())?;
    write_json(&file, &value)?;
    Ok(items)
}

#[tauri::command]
pub fn save_user_preset(name: String, document: IconDocument, app: AppHandle) -> Result<(), String> {
    document.validate().map_err(|e| e.to_string())?;
    let clean = name.trim();
    if clean.is_empty() || clean.chars().count() > 80 { return Err("Preset names must contain 1–80 characters".into()); }
    let folder = data_root(&app)?.join("presets");
    let path = folder.join("my-presets.json");
    let mut pack = read_json(&path, json!({
        "format":"icon-studio-presets","version":1,"pack":"user","title":"My Presets","presets":[]
    }));
    let presets = pack.get_mut("presets").and_then(Value::as_array_mut)
        .ok_or_else(|| "User preset library is not a valid preset pack".to_owned())?;
    let mut preset = json!({
        "name": clean, "description": "User-created design", "tags": [],
        "canvas_size": document.document.canvas_size,
        "background": document.document.background,
        "layers": document.layers,
        "groups": document.groups
    });
    if let Some(existing) = presets.iter_mut().find(|v| v.get("name").and_then(Value::as_str) == Some(clean)) {
        *existing = preset;
    } else { presets.push(preset.take()); }
    write_json(&path, &pack)
}

#[tauri::command]
pub fn delete_user_preset(name: String, app: AppHandle) -> Result<bool, String> {
    let path = data_root(&app)?.join("presets").join("my-presets.json");
    if !path.is_file() { return Ok(false); }
    let mut pack = read_json(&path, json!({}));
    let presets = pack.get_mut("presets").and_then(Value::as_array_mut)
        .ok_or_else(|| "User preset library is not valid".to_owned())?;
    let before = presets.len();
    presets.retain(|v| v.get("name").and_then(Value::as_str) != Some(name.as_str()));
    if presets.len() != before { write_json(&path, &pack)?; return Ok(true); }
    Ok(false)
}

#[tauri::command]
pub fn list_user_presets(app: AppHandle) -> Result<Vec<Value>, String> {
    let path = data_root(&app)?.join("presets").join("my-presets.json");
    if !path.is_file() { return Ok(Vec::new()); }
    let pack = read_json(&path, json!({}));
    let pack_id = pack.get("pack").and_then(Value::as_str).unwrap_or("user");
    let category = pack.get("title").and_then(Value::as_str).unwrap_or("My Presets");
    let presets = pack.get("presets").and_then(Value::as_array).cloned().unwrap_or_default();
    Ok(presets.into_iter().map(|p| {
        let name = p.get("name").and_then(Value::as_str).unwrap_or("Untitled");
        json!({
            "id": format!("{}/{}",pack_id,name.to_ascii_lowercase().replace(' ', "-")),
            "pack": pack_id, "category": category, "name": name,
            "description": p.get("description").and_then(Value::as_str).unwrap_or(""),
            "tags": p.get("tags").cloned().unwrap_or_else(|| json!([])),
            "layers": p.get("layers").cloned().unwrap_or_else(|| json!([])),
            "groups": p.get("groups").cloned().unwrap_or_else(|| json!([])),
            "canvas_size": p.get("canvas_size").cloned(),
            "background": p.get("background").cloned()
        })
    }).collect())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserComponent {
    pub id: String,
    pub name: String,
    pub layers: Vec<Layer>,
    pub group: Option<Group>,
    pub created_at: String,
    pub modified_at: String,
}

fn components_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_root(app)?.join("components.json"))
}

#[tauri::command]
pub fn list_components(app: AppHandle) -> Result<Vec<UserComponent>, String> {
    let path = components_path(&app)?;
    if !path.is_file() { return Ok(Vec::new()); }
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    serde_json::from_slice(&bytes).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_component(
    name: String,
    mut layers: Vec<Layer>,
    group: Option<Group>,
    app: AppHandle,
) -> Result<UserComponent, String> {
    let clean = name.trim();
    if clean.is_empty() || clean.chars().count() > 80 {
        return Err("Component names must contain 1–80 characters".into());
    }
    if layers.is_empty() || layers.len() > 50 {
        return Err("A reusable component must contain 1–50 layers".into());
    }
    let mut validation = IconDocument::starter();
    validation.layers = layers.clone();
    validation.selected = Some(0);
    validation.groups = group.clone().into_iter().collect();
    validation.validate().map_err(|error| error.to_string())?;

    let path = components_path(&app)?;
    let mut components = list_components(app)?;
    let now = chrono::Utc::now().to_rfc3339();
    let existing = components.iter().position(|item| item.name.eq_ignore_ascii_case(clean));
    let id = existing.map(|index| components[index].id.clone()).unwrap_or_else(|| uuid::Uuid::new_v4().simple().to_string());
    let created_at = existing.map(|index| components[index].created_at.clone()).unwrap_or_else(|| now.clone());
    let component = UserComponent {
        id, name: clean.to_owned(), layers: std::mem::take(&mut layers), group,
        created_at, modified_at: now,
    };
    if let Some(index) = existing { components[index] = component.clone(); }
    else { components.push(component.clone()); }
    components.sort_by(|a,b|a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    let value = serde_json::to_value(&components).map_err(|error| error.to_string())?;
    write_json(&path, &value)?;
    Ok(component)
}

#[tauri::command]
pub fn delete_component(id: String, app: AppHandle) -> Result<bool, String> {
    let path = components_path(&app)?;
    if !path.is_file() { return Ok(false); }
    let mut components = list_components(app)?;
    let before = components.len();
    components.retain(|item| item.id != id);
    if components.len() == before { return Ok(false); }
    let value = serde_json::to_value(&components).map_err(|error| error.to_string())?;
    write_json(&path, &value)?;
    Ok(true)
}


#[cfg(test)]
mod session_tests {
    use super::*;

    #[test]
    fn recent_projects_are_canonical_deduplicated_and_bounded() {
        let directory = tempfile::tempdir().unwrap();
        let project = directory.path().join("project.icstudio");
        fs::write(&project, "{}").unwrap();
        let alias = directory.path().join(".").join("project.icstudio");
        let missing = directory.path().join("missing.icstudio");
        let paths = normalize_recent_projects(vec![
            project.to_string_lossy().into_owned(),
            alias.to_string_lossy().into_owned(),
            missing.to_string_lossy().into_owned(),
        ]);
        assert_eq!(paths.len(), 1);
        assert_eq!(paths[0], project.canonicalize().unwrap().to_string_lossy().into_owned());
    }

    #[test]
    fn recent_project_history_keeps_the_most_recent_twenty() {
        let directory = tempfile::tempdir().unwrap();
        let mut paths = Vec::new();
        for index in 0..25 {
            let path = directory.path().join(format!("{index}.icstudio"));
            fs::write(&path, "{}").unwrap();
            paths.push(path.to_string_lossy().into_owned());
        }
        let normalized = normalize_recent_projects(paths);
        assert_eq!(normalized.len(), MAX_RECENT_PROJECTS);
    }

    #[test]
    fn settings_must_be_an_object_within_the_size_limit() {
        assert!(validate_settings(&serde_json::json!({"theme":"dark"})).is_ok());
        assert!(validate_settings(&serde_json::json!(["not", "an", "object"])).is_err());
        let oversized = serde_json::json!({"large": "x".repeat(MAX_SETTINGS_BYTES)});
        assert!(validate_settings(&oversized).unwrap_err().contains("256 KB"));
    }

    #[test]
    fn missing_settings_use_defaults_but_corrupt_settings_are_not_silently_reset() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("settings.json");
        assert_eq!(read_settings(&path).unwrap(), json!({}));
        fs::write(&path, b"{broken").unwrap();
        assert!(read_settings(&path).unwrap_err().contains("left untouched"));
        fs::write(&path, br#"{"theme":"dark"}"#).unwrap();
        assert_eq!(read_settings(&path).unwrap(), json!({"theme":"dark"}));
    }
}

// Import package definitions without replacing existing local library entries.
pub(crate) fn import_components(app: &AppHandle, incoming: Vec<UserComponent>) -> Result<(),String> {
    if incoming.is_empty() { return Ok(()); }
    let mut components=list_components(app.clone())?;
    for item in incoming {
        if !components.iter().any(|existing| existing.id==item.id) { components.push(item); }
    }
    let value=serde_json::to_value(components).map_err(|e| e.to_string())?;
    write_json(&components_path(app)?, &value)
}
