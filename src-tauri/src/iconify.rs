use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{fs, sync::Mutex, time::Duration};

// Serialize attribution read-modify-write transactions so simultaneous imports
// cannot overwrite one another's ledger updates.
static ATTRIBUTION_LOCK: Mutex<()> = Mutex::new(());
use tauri::{AppHandle, Manager};
use thiserror::Error;

#[derive(Debug, Error)]
enum IconifyError {
    #[error("Iconify request failed: {0}")]
    Request(#[from] reqwest::Error),
    #[error("Application data path is unavailable: {0}")]
    AppPath(String),
    #[error("Iconify returned an invalid response: {0}")]
    Response(String),
    #[error("File operation failed: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize)]
pub struct IconifySearchResult {
    pub id: String,
    pub prefix: String,
    pub name: String,
    pub collection_name: String,
    pub author_name: String,
    pub license_title: String,
    pub license_spdx: String,
    pub license_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IconifyAttribution {
    pub icon_id: String,
    pub author_name: String,
    pub collection_name: String,
    pub license_title: String,
    pub license_spdx: String,
    pub license_url: String,
    pub source_url: String,
    pub asset_path: String,
    pub imported_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct IconifyImportResult {
    pub name: String,
    pub path: String,
    pub kind: String,
    pub size_bytes: u64,
    pub attribution: IconifyAttribution,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("IconStudio/2.0 (+https://github.com/caes-ran-northiam-1000/icon-studio)")
        .timeout(Duration::from_secs(18))
        .build()
        .map_err(|error| error.to_string())
}

fn collection_info(value: &Value, prefix: &str) -> (String, String, String, String, String) {
    let collection = value.get("collections").and_then(|v| v.get(prefix)).unwrap_or(&Value::Null);
    let name = collection.get("name").and_then(Value::as_str).unwrap_or(prefix).to_owned();
    let author = collection.get("author").and_then(|v| v.get("name")).and_then(Value::as_str).unwrap_or("Unknown author").to_owned();
    let license = collection.get("license").unwrap_or(&Value::Null);
    let title = license.get("title").and_then(Value::as_str).unwrap_or("See collection license").to_owned();
    let spdx = license.get("spdx").and_then(Value::as_str).unwrap_or("NOASSERTION").to_owned();
    let url = license.get("url").and_then(Value::as_str).unwrap_or("").to_owned();
    (name, author, title, spdx, url)
}

fn valid_identifier(value: &str) -> bool {
    !value.is_empty() && value.len() <= 80 &&
        value.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

const MAX_ICONIFY_SVG_BYTES: usize = 1024 * 1024;

fn append_bounded_chunk(buffer: &mut Vec<u8>, chunk: &[u8], limit: usize) -> Result<(), String> {
    if buffer.len().saturating_add(chunk.len()) > limit {
        return Err(format!("Iconify SVG exceeds the {} MB import limit", limit / (1024 * 1024)));
    }
    buffer.extend_from_slice(chunk);
    Ok(())
}

fn safe_svg(source: &str) -> Result<(), String> {
    crate::svg_sanitizer::validate_svg(source, MAX_ICONIFY_SVG_BYTES)
        .map_err(|message| IconifyError::Response(message).to_string())
}

fn write_json_atomic(path: &std::path::Path, value: &Value) -> Result<(), String> {
    let parent = path.parent().unwrap_or_else(|| std::path::Path::new("."));
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let bytes = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    write_bytes_atomic(path, &bytes)
}

fn write_bytes_atomic(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().unwrap_or_else(|| std::path::Path::new("."));
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent).map_err(|error| error.to_string())?;
    use std::io::Write;
    temporary.write_all(bytes).map_err(|error| error.to_string())?;
    temporary.as_file().sync_all().map_err(|error| error.to_string())?;
    temporary.persist(path).map_err(|error| error.error.to_string())?;
    Ok(())
}

fn updated_attribution_ledger(
    existing: Option<&[u8]>,
    attribution: &IconifyAttribution,
) -> Result<Vec<u8>, String> {
    let mut records: Vec<IconifyAttribution> = match existing {
        Some(bytes) => serde_json::from_slice(bytes)
            .map_err(|error| format!("Iconify attribution ledger is invalid and was left untouched: {error}"))?,
        None => Vec::new(),
    };
    records.retain(|record| record.icon_id != attribution.icon_id);
    records.push(attribution.clone());
    serde_json::to_vec_pretty(&records).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn search_iconify_icons(query: String, limit: Option<usize>) -> Result<Vec<IconifySearchResult>, String> {
    let query = query.trim();
    if query.chars().count() < 2 || query.chars().count() > 64 {
        return Err("Enter a search term containing 2–64 characters".into());
    }
    let limit = limit.unwrap_or(64).clamp(32, 128);
    let client = client()?;
    let limit_string = limit.to_string();
    let response = client.get("https://api.iconify.design/search")
        .query(&[("query", query), ("limit", limit_string.as_str())])
        .send().await.map_err(IconifyError::from)
        .and_then(|response| response.error_for_status().map_err(IconifyError::from))
        .map_err(|error| error.to_string())?
        .json::<Value>().await.map_err(|error| error.to_string())?;
    let icons = response.get("icons").and_then(Value::as_array).cloned().unwrap_or_default();
    let mut results = Vec::new();
    for item in icons {
        let Some(id) = item.as_str() else { continue; };
        let Some((prefix, name)) = id.split_once(':') else { continue; };
        let (collection_name, author_name, license_title, license_spdx, license_url) =
            collection_info(&response, prefix);
        results.push(IconifySearchResult {
            id: id.to_owned(), prefix: prefix.to_owned(), name: name.to_owned(),
            collection_name, author_name, license_title, license_spdx, license_url,
        });
    }
    Ok(results)
}

#[tauri::command]
pub async fn import_iconify_icon(icon_id: String, app: AppHandle) -> Result<IconifyImportResult, String> {
    let (prefix, name) = icon_id.split_once(':')
        .ok_or_else(|| "Iconify icon IDs must use the prefix:name format".to_owned())?;
    if !valid_identifier(prefix) || !valid_identifier(name) {
        return Err("Iconify icon ID contains unsupported characters".into());
    }

    let client = client()?;
    let collection = client.get("https://api.iconify.design/collection")
        .query(&[("prefix", prefix), ("info", "1")])
        .send().await.map_err(|error| error.to_string())?
        .error_for_status().map_err(|error| error.to_string())?
        .json::<Value>().await.map_err(|error| error.to_string())?;
    let info = collection.get("info").cloned().unwrap_or_else(|| collection.clone());
    let name_value = info.get("name").and_then(Value::as_str).unwrap_or(prefix).to_owned();
    let author = info.get("author").and_then(|v| v.get("name")).and_then(Value::as_str).unwrap_or("Unknown author").to_owned();
    let license = info.get("license").unwrap_or(&Value::Null);
    let license_title = license.get("title").and_then(Value::as_str).unwrap_or("See collection license").to_owned();
    let license_spdx = license.get("spdx").and_then(Value::as_str).unwrap_or("NOASSERTION").to_owned();
    let license_url = license.get("url").and_then(Value::as_str).unwrap_or("").to_owned();

    let source_url = format!("https://api.iconify.design/{prefix}/{name}.svg");
    let mut response = client.get(&source_url).send().await.map_err(|error| error.to_string())?
        .error_for_status().map_err(|error| error.to_string())?;
    if response.content_length().is_some_and(|length| length > MAX_ICONIFY_SVG_BYTES as u64) {
        return Err("Iconify SVG exceeds the 1 MB import limit".into());
    }
    let capacity = response.content_length().unwrap_or(16 * 1024)
        .min(MAX_ICONIFY_SVG_BYTES as u64) as usize;
    let mut bytes = Vec::with_capacity(capacity);
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        append_bounded_chunk(&mut bytes, &chunk, MAX_ICONIFY_SVG_BYTES)?;
    }
    let svg = String::from_utf8(bytes).map_err(|error| format!("Iconify returned invalid UTF-8: {error}"))?;
    safe_svg(&svg)?;

    let data_root = app.path().app_data_dir().map_err(|error| IconifyError::AppPath(error.to_string()).to_string())?;
    let asset_root = data_root.join("assets").join("user");
    fs::create_dir_all(&asset_root).map_err(|error| IconifyError::Io(error).to_string())?;
    // Each import gets a unique immutable asset path. This prevents a failed
    // attribution-ledger update from destroying an earlier successfully imported
    // asset with the same Iconify ID.
    let target_name = format!("iconify-{prefix}-{name}-{}.svg", &uuid::Uuid::new_v4().simple().to_string()[..8]);
    let target = asset_root.join(&target_name);
    let mut temporary = tempfile::NamedTempFile::new_in(&asset_root).map_err(|error| error.to_string())?;
    use std::io::Write;
    temporary.write_all(svg.as_bytes()).map_err(|error| error.to_string())?;
    temporary.as_file().sync_all().map_err(|error| error.to_string())?;
    temporary.persist(&target).map_err(|error| error.error.to_string())?;

    let attribution = IconifyAttribution {
        icon_id: icon_id.clone(), author_name: author, collection_name: name_value,
        license_title, license_spdx, license_url, source_url,
        asset_path: format!("user/{target_name}"), imported_at: chrono::Utc::now().to_rfc3339(),
    };
    let attribution_path = data_root.join("iconify-attributions.json");
    let _ledger_guard = ATTRIBUTION_LOCK.lock()
        .map_err(|_| "Iconify attribution ledger is unavailable because its lock was poisoned".to_owned())?;
    let existing_ledger = match fs::read(&attribution_path) {
        Ok(bytes) => Some(bytes),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => {
            let _ = fs::remove_file(&target);
            return Err(format!("Could not read Iconify attribution ledger: {error}"));
        }
    };
    let ledger = match updated_attribution_ledger(existing_ledger.as_deref(), &attribution) {
        Ok(bytes) => bytes,
        Err(error) => {
            let _ = fs::remove_file(&target);
            return Err(error);
        }
    };
    if let Err(error) = write_bytes_atomic(&attribution_path, &ledger) {
        let _ = fs::remove_file(&target);
        return Err(format!("Icon was not imported because attribution could not be saved: {error}"));
    }

    let metadata = target.metadata().map_err(|error| error.to_string())?;
    Ok(IconifyImportResult {
        name: format!("{prefix}:{name}"), path: attribution.asset_path.clone(),
        kind: "svg".into(), size_bytes: metadata.len(), attribution,
    })
}

#[tauri::command]
pub fn list_iconify_attributions(app: AppHandle) -> Result<Vec<IconifyAttribution>, String> {
    let root = app.path().app_data_dir().map_err(|error| error.to_string())?;
    let path = root.join("iconify-attributions.json");
    if !path.is_file() { return Ok(Vec::new()); }
    let _ledger_guard = ATTRIBUTION_LOCK.lock()
        .map_err(|_| "Iconify attribution ledger is unavailable because its lock was poisoned".to_owned())?;
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    serde_json::from_slice(&bytes).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn attribution(id: &str, path: &str) -> IconifyAttribution {
        IconifyAttribution {
            icon_id: id.into(),
            author_name: "Author".into(),
            collection_name: "Collection".into(),
            license_title: "MIT".into(),
            license_spdx: "MIT".into(),
            license_url: "https://example.invalid/license".into(),
            source_url: "https://api.iconify.design/test/icon.svg".into(),
            asset_path: path.into(),
            imported_at: "2026-12-25T00:00:00Z".into(),
        }
    }

    #[test]
    fn attribution_update_preserves_other_imports_and_replaces_same_icon_record() {
        let first = attribution("test:one", "user/one.svg");
        let second = attribution("test:two", "user/two.svg");
        let initial = updated_attribution_ledger(None, &first).unwrap();
        let with_second = updated_attribution_ledger(Some(&initial), &second).unwrap();
        let replacement = attribution("test:one", "user/one-new.svg");
        let final_bytes = updated_attribution_ledger(Some(&with_second), &replacement).unwrap();
        let records: Vec<IconifyAttribution> = serde_json::from_slice(&final_bytes).unwrap();
        assert_eq!(records.len(), 2);
        assert!(records.iter().any(|record| record.asset_path == "user/one-new.svg"));
        assert!(records.iter().any(|record| record.icon_id == "test:two"));
    }

    #[test]
    fn corrupt_attribution_ledger_is_rejected_instead_of_silently_reset() {
        let result = updated_attribution_ledger(Some(b"{broken"), &attribution("test:one", "user/one.svg"));
        assert!(result.unwrap_err().contains("left untouched"));
    }

    #[test]
    fn empty_attribution_ledger_is_valid() {
        let bytes = updated_attribution_ledger(Some(b"[]"), &attribution("test:one", "user/one.svg")).unwrap();
        let records: Vec<IconifyAttribution> = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(records.len(), 1);
    }

    #[test]
    fn iconify_download_limit_is_enforced_incrementally() {
        let mut bytes = Vec::new();
        assert!(append_bounded_chunk(&mut bytes, b"1234", 8).is_ok());
        assert!(append_bounded_chunk(&mut bytes, b"5678", 8).is_ok());
        assert!(append_bounded_chunk(&mut bytes, b"9", 8).is_err());
        assert_eq!(bytes, b"12345678");
    }
}
