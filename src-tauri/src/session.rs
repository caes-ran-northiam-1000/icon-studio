use crate::{model::{Group, IconDocument, Layer}, storage, AppState};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager, State};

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

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<Value, String> {
    Ok(read_json(&data_root(&app)?.join("settings.json"), json!({})))
}

#[tauri::command]
pub fn set_settings(settings: Value, app: AppHandle) -> Result<(), String> {
    if !settings.is_object() { return Err("Settings must be a JSON object".into()); }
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

#[tauri::command]
pub fn remember_project(path: String, app: AppHandle) -> Result<Vec<String>, String> {
    let file = data_root(&app)?.join("recent.json");
    let current = read_json(&file, json!([]));
    let mut items: Vec<String> = current.as_array().into_iter().flatten()
        .filter_map(|v| v.as_str().map(str::to_owned)).filter(|v| v != &path).collect();
    items.insert(0, path);
    items.truncate(20);
    let value = serde_json::to_value(&items).map_err(|e| e.to_string())?;
    write_json(&file, &value)?;
    Ok(items)
}

#[tauri::command]
pub fn list_recent_projects(app: AppHandle) -> Result<Vec<String>, String> {
    let file = data_root(&app)?.join("recent.json");
    let current = read_json(&file, json!([]));
    Ok(current.as_array().into_iter().flatten().filter_map(|v| v.as_str().map(str::to_owned))
        .filter(|path| Path::new(path).is_file()).collect())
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
    let slug = clean.to_ascii_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect::<String>();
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
    let _ = slug;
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
