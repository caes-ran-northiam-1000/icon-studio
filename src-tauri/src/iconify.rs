use serde::Serialize;
use serde_json::Value;
use std::{fs, time::Duration};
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

#[derive(Debug, Clone, Serialize)]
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

fn safe_svg(source: &str) -> Result<(), String> {
    if source.len() > 1024 * 1024 {
        return Err(IconifyError::Response("SVG exceeds the 1 MiB import limit".into()).to_string());
    }
    let lower = source.to_ascii_lowercase();
    if !lower.contains("<svg") {
        return Err(IconifyError::Response("The API response is not an SVG document".into()).to_string());
    }
    let forbidden = [
        "<script", "<foreignobject", "<iframe", "<!doctype", "<!entity",
        "javascript:", "file://", "onload=", "onerror=", "onbegin=",
        "href=\"http", "href='http", "xlink:href=\"http", "xlink:href='http",
        "url(http", "url('http", "url(\"http", "@import",
    ];
    if forbidden.iter().any(|needle| lower.contains(needle)) {
        return Err(IconifyError::Response("The SVG contains active content or an external reference".into()).to_string());
    }
    Ok(())
}

fn write_json_atomic(path: &std::path::Path, value: &Value) -> Result<(), String> {
    let parent = path.parent().unwrap_or_else(|| std::path::Path::new("."));
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let bytes = serde_json::to_vec_pretty(value).map_err(|error| error.to_string())?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent).map_err(|error| error.to_string())?;
    use std::io::Write;
    temporary.write_all(&bytes).map_err(|error| error.to_string())?;
    temporary.as_file().sync_all().map_err(|error| error.to_string())?;
    temporary.persist(path).map_err(|error| error.error.to_string())?;
    Ok(())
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
    let svg = client.get(&source_url).send().await.map_err(|error| error.to_string())?
        .error_for_status().map_err(|error| error.to_string())?
        .text().await.map_err(|error| error.to_string())?;
    safe_svg(&svg)?;

    let data_root = app.path().app_data_dir().map_err(|error| IconifyError::AppPath(error.to_string()).to_string())?;
    let asset_root = data_root.join("assets").join("user");
    fs::create_dir_all(&asset_root).map_err(|error| IconifyError::Io(error).to_string())?;
    let target_name = format!("iconify-{prefix}-{name}.svg");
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
    let mut records = fs::read(&attribution_path).ok()
        .and_then(|bytes| serde_json::from_slice::<Vec<IconifyAttribution>>(&bytes).ok())
        .unwrap_or_default();
    records.retain(|record| record.icon_id != icon_id);
    records.push(attribution.clone());
    let value = serde_json::to_value(records).map_err(|error| error.to_string())?;
    write_json_atomic(&attribution_path, &value)?;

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
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    serde_json::from_slice(&bytes).map_err(|error| error.to_string())
}