use crate::{commands::{asset_root, resource_root}, model::{IconDocument, Layer}, render, session::{self, UserComponent}};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, BTreeSet, hash_map::DefaultHasher}, fs, hash::{Hash, Hasher},
    io::Write, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

const MAX_PACKAGE: usize = 64 * 1024 * 1024;
const MAX_ASSET: usize = 5 * 1024 * 1024;
#[derive(Serialize, Deserialize)]
struct EmbeddedAsset { extension: String, data: String }
#[derive(Serialize, Deserialize)]
struct Package {
    format: String,
    version: u32,
    document: IconDocument,
    assets: BTreeMap<String, EmbeddedAsset>,
    font_dependencies: BTreeSet<String>,
    #[serde(default)]
    components: Vec<UserComponent>,
}
fn layers(doc: &IconDocument) -> impl Iterator<Item=&Layer> {
    doc.layers.iter().chain(doc.artboards.iter().flat_map(|board| board.layers.iter()))
}
fn layers_mut(doc: &mut IconDocument) -> impl Iterator<Item=&mut Layer> {
    doc.layers.iter_mut().chain(doc.artboards.iter_mut().flat_map(|board| board.layers.iter_mut()))
}
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    temp.write_all(bytes).and_then(|_| temp.as_file().sync_all()).map_err(|e| e.to_string())?;
    temp.persist(path).map_err(|e| e.error.to_string())?;
    Ok(())
}
#[tauri::command]
pub fn save_package(path: String, document: IconDocument, app: AppHandle) -> Result<String,String> {
    document.validate().map_err(|e| e.to_string())?;
    let assets_root = asset_root(&app)?;
    let resources = resource_root(&app)?;
    let mut assets = BTreeMap::new();
    let mut fonts = BTreeSet::new();
    let component_ids: BTreeSet<String> = layers(&document).filter_map(|l| l.component_id.clone()).collect();
    let components: Vec<UserComponent> = session::list_components(app.clone())?.into_iter()
        .filter(|c| component_ids.contains(&c.id)).collect();
    for layer in layers(&document).chain(components.iter().flat_map(|c| c.layers.iter())) {
        if layer.overlay.kind == "text" { fonts.insert(layer.overlay.font_family.clone()); }
        if layer.overlay.kind != "file" { continue; }
        let key = &layer.overlay.file_path;
        if assets.contains_key(key) { continue; }
        let source = render::resolve_asset(key, Some(&assets_root), Some(&resources))
            .ok_or_else(|| format!("Missing asset: {key}"))?;
        let extension = source.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
        if !["svg","png","jpg","jpeg","bmp","ico"].contains(&extension.as_str()) {
            return Err(format!("Unsupported asset: {key}"));
        }
        let bytes = fs::read(source).map_err(|e| e.to_string())?;
        if bytes.len() > MAX_ASSET { return Err(format!("Asset exceeds size limit: {key}")); }
        assets.insert(key.clone(), EmbeddedAsset { extension, data: STANDARD.encode(bytes) });
    }
    let package = Package { format:"icon-studio-package".into(), version:1, document, assets, font_dependencies:fonts, components };
    let bytes = serde_json::to_vec(&package).map_err(|e| e.to_string())?;
    if bytes.len() > MAX_PACKAGE { return Err("Package exceeds 64 MB".into()); }
    let path = PathBuf::from(path);
    write_atomic(&path, &bytes)?;
    Ok(path.to_string_lossy().into_owned())
}
pub(crate) fn load_package_if_present(path: &Path, app: &AppHandle) -> Result<Option<IconDocument>,String> {
    let size = fs::metadata(path).map_err(|e| e.to_string())?.len();
    if size > MAX_PACKAGE as u64 { return Err("Project exceeds 64 MB".into()); }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let value: serde_json::Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    if value.get("format").and_then(|v| v.as_str()) != Some("icon-studio-package") { return Ok(None); }
    let mut package: Package = serde_json::from_value(value).map_err(|e| e.to_string())?;
    if package.version != 1 { return Err("Unsupported package version".into()); }
    let root = asset_root(app)?.join("portable");
    let mut paths = BTreeMap::new();
    let mut decoded = Vec::new();
    for (key, asset) in package.assets {
        if !["svg","png","jpg","jpeg","bmp","ico"].contains(&asset.extension.as_str()) {
            return Err("Unsupported package asset".into());
        }
        let data = STANDARD.decode(asset.data).map_err(|e| e.to_string())?;
        if data.len() > MAX_ASSET { return Err("Package asset exceeds 5 MB".into()); }
        if asset.extension == "svg" {
            let text = std::str::from_utf8(&data).map_err(|e| e.to_string())?;
            crate::svg_sanitizer::validate_svg(text, MAX_ASSET)?;
        }
        let name = format!("{}.{}",Uuid::new_v4(),asset.extension);
        paths.insert(key, format!("portable/{name}"));
        decoded.push((name,data));
    }
    for layer in layers_mut(&mut package.document).chain(package.components.iter_mut().flat_map(|c| c.layers.iter_mut())) {
        if layer.overlay.kind == "file" {
            layer.overlay.file_path = paths.get(&layer.overlay.file_path)
                .ok_or_else(|| format!("Missing packaged asset: {}",layer.overlay.file_path))?.clone();
        }
    }
    package.document.validate().map_err(|e| e.to_string())?;
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    for (name,data) in decoded { write_atomic(&root.join(name), &data)?; }
    session::import_components(app, package.components)?;
    Ok(Some(package.document))
}

#[derive(Serialize,Deserialize,Clone)]
pub struct VersionInfo { id:String, name:String, created_at:String }
fn version_root(app:&AppHandle, project:&str) -> Result<PathBuf,String> {
    let mut hash = DefaultHasher::new();
    project.hash(&mut hash);
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("versions").join(format!("{:016x}",hash.finish())))
}
#[tauri::command]
pub fn save_version(project:String,name:String,document:IconDocument,app:AppHandle) -> Result<VersionInfo,String> {
    document.validate().map_err(|e| e.to_string())?;
    if name.trim().is_empty() || name.chars().count()>80 { return Err("Use a version name of 1–80 characters".into()); }
    let info = VersionInfo { id:Uuid::new_v4().to_string(), name:name.trim().into(), created_at:chrono::Utc::now().to_rfc3339() };
    let bytes = serde_json::to_vec(&(info.clone(),document)).map_err(|e| e.to_string())?;
    write_atomic(&version_root(&app,&project)?.join(format!("{}.json",info.id)), &bytes)?;
    Ok(info)
}
#[tauri::command]
pub fn list_versions(project:String,app:AppHandle) -> Result<Vec<VersionInfo>,String> {
    let root=version_root(&app,&project)?;
    if !root.exists() { return Ok(Vec::new()); }
    let mut result=Vec::new();
    for entry in fs::read_dir(root).map_err(|e| e.to_string())?.flatten() {
        if let Ok(bytes)=fs::read(entry.path()) {
            if let Ok((info,_))=serde_json::from_slice::<(VersionInfo,IconDocument)>(&bytes) { result.push(info); }
        }
    }
    result.sort_by(|a,b| b.created_at.cmp(&a.created_at));
    Ok(result)
}
#[tauri::command]
pub fn load_version(project:String,id:String,app:AppHandle) -> Result<IconDocument,String> {
    Uuid::parse_str(&id).map_err(|_| "Invalid version ID")?;
    let bytes=fs::read(version_root(&app,&project)?.join(format!("{id}.json"))).map_err(|e| e.to_string())?;
    let (_,document):(VersionInfo,IconDocument)=serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    document.validate().map_err(|e| e.to_string())?;
    Ok(document)
}
#[tauri::command]
pub fn open_package(path:String,app:AppHandle) -> Result<IconDocument,String> {
    load_package_if_present(Path::new(&path),&app)?.ok_or_else(|| "Not a portable package".into())
}
