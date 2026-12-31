use crate::{model::{IconDocument,ModelError},render,storage,AppState};
use serde::Serialize;
use std::{fs,path::{Path,PathBuf},sync::MutexGuard};
use tauri::{AppHandle,Manager,State};
use thiserror::Error;
use walkdir::WalkDir;

#[derive(Debug,Error)]
enum CommandError{
    #[error(transparent)]Model(#[from]ModelError),
    #[error(transparent)]Storage(#[from]storage::StorageError),
    #[error(transparent)]Render(#[from]render::RenderError),
    #[error("Application path is unavailable: {0}")]Path(String),
    #[error("Asset is not supported: {0}")]Asset(String),
    #[error("File operation failed: {0}")]Io(#[from]std::io::Error),
    #[error("Document state is unavailable")]State,
}
impl From<CommandError> for String{fn from(value:CommandError)->Self{value.to_string()}}
fn lock_document<'a>(state:&'a State<'_,AppState>)->Result<MutexGuard<'a,IconDocument>,String>{
    state.document.lock().map_err(|_|CommandError::State.to_string())
}
fn app_data(app:&AppHandle)->Result<PathBuf,String>{
    app.path().app_data_dir().map_err(|e|CommandError::Path(e.to_string()).to_string())
}
pub(crate) fn asset_root(app:&AppHandle)->Result<PathBuf,String>{Ok(app_data(app)?.join("assets"))}
pub(crate) fn resource_root(app:&AppHandle)->Result<PathBuf,String>{
    if let Ok(root)=app.path().resource_dir(){
        if root.join("data").is_dir() || root.join("assets").is_dir(){return Ok(root);}
    }
    std::env::current_dir().map_err(|e|CommandError::Path(e.to_string()).to_string())
}

fn safe_svg(source:&str)->Result<String,String>{
    crate::svg_sanitizer::validate_svg(source,5*1024*1024)
        .map(|()|source.to_owned())
        .map_err(|message|CommandError::Asset(message).to_string())
}

const MAX_RASTER_EDGE: u32 = 8192;
const MAX_RASTER_PIXELS: u64 = 32 * 1024 * 1024;

fn raster_dimensions(extension: &str, bytes: &[u8]) -> Option<(u32, u32)> {
    match extension {
        "png" => {
            if bytes.len() < 24 || bytes.get(12..16)? != b"IHDR" { return None; }
            Some((
                u32::from_be_bytes(bytes.get(16..20)?.try_into().ok()?),
                u32::from_be_bytes(bytes.get(20..24)?.try_into().ok()?),
            ))
        }
        "jpg" | "jpeg" => {
            if !bytes.starts_with(&[0xff, 0xd8]) { return None; }
            let mut cursor = 2usize;
            while cursor + 1 < bytes.len() {
                while cursor < bytes.len() && bytes[cursor] == 0xff { cursor += 1; }
                if cursor >= bytes.len() { return None; }
                let marker = bytes[cursor];
                cursor += 1;
                if marker == 0xda || marker == 0xd9 { break; }
                if marker == 0x01 || (0xd0..=0xd8).contains(&marker) { continue; }
                if cursor + 2 > bytes.len() { return None; }
                let segment_len = u16::from_be_bytes([bytes[cursor], bytes[cursor + 1]]) as usize;
                if segment_len < 2 || cursor.checked_add(segment_len)? > bytes.len() { return None; }
                let is_frame = matches!(
                    marker,
                    0xc0 | 0xc1 | 0xc2 | 0xc3 | 0xc5 | 0xc6 | 0xc7 | 0xc9 | 0xca | 0xcb | 0xcd | 0xce | 0xcf
                );
                if is_frame {
                    if segment_len < 7 { return None; }
                    let height = u16::from_be_bytes([bytes[cursor + 3], bytes[cursor + 4]]) as u32;
                    let width = u16::from_be_bytes([bytes[cursor + 5], bytes[cursor + 6]]) as u32;
                    return Some((width, height));
                }
                cursor += segment_len;
            }
            None
        }
        "bmp" => {
            if bytes.len() < 26 || !bytes.starts_with(b"BM") { return None; }
            let dib_size = u32::from_le_bytes(bytes.get(14..18)?.try_into().ok()?);
            if dib_size < 40 { return None; }
            let width = i32::from_le_bytes(bytes.get(18..22)?.try_into().ok()?);
            let height = i32::from_le_bytes(bytes.get(22..26)?.try_into().ok()?);
            if width <= 0 || height == 0 { return None; }
            Some((width as u32, height.unsigned_abs()))
        }
        "ico" => {
            if bytes.len() < 22 || bytes.get(0..4)? != [0, 0, 1, 0] { return None; }
            let count = u16::from_le_bytes(bytes.get(4..6)?.try_into().ok()?) as usize;
            let directory_end = 6usize.checked_add(count.checked_mul(16)?)?;
            if count == 0 || directory_end > bytes.len() { return None; }
            let width = if bytes[6] == 0 { 256 } else { bytes[6] as u32 };
            let height = if bytes[7] == 0 { 256 } else { bytes[7] as u32 };
            let data_size = u32::from_le_bytes(bytes.get(14..18)?.try_into().ok()?) as usize;
            let data_offset = u32::from_le_bytes(bytes.get(18..22)?.try_into().ok()?) as usize;
            if data_size == 0 || data_offset < directory_end || data_offset.checked_add(data_size)? > bytes.len() {
                return None;
            }
            Some((width, height))
        }
        _ => None,
    }
}

fn validate_raster_asset(extension: &str, bytes: &[u8]) -> Result<(), String> {
    let signature_valid = match extension {
        "png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "jpg" | "jpeg" => bytes.starts_with(&[0xff, 0xd8, 0xff]),
        "bmp" => bytes.starts_with(b"BM"),
        "ico" => bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]),
        _ => false,
    };
    if !signature_valid {
        return Err(format!("The selected file is not a valid {} image.", extension.to_uppercase()));
    }
    let (width, height) = raster_dimensions(extension, bytes)
        .ok_or_else(|| format!("The selected {} image has an incomplete or malformed header.", extension.to_uppercase()))?;
    let pixels = u64::from(width).checked_mul(u64::from(height)).unwrap_or(u64::MAX);
    if width == 0 || height == 0 || width > MAX_RASTER_EDGE || height > MAX_RASTER_EDGE || pixels > MAX_RASTER_PIXELS {
        return Err(format!(
            "Image dimensions exceed the import limit of {} pixels per edge and {} megapixels.",
            MAX_RASTER_EDGE, MAX_RASTER_PIXELS / (1024 * 1024)
        ));
    }
    Ok(())
}

#[derive(Debug,Clone,Serialize)]
pub struct AssetEntry{pub name:String,pub path:String,pub kind:String,pub size_bytes:u64,pub category:String,pub tags:Vec<String>}
#[derive(Debug,Clone,Serialize)]
pub struct AppInfo{pub name:String,pub version:String,pub engine:String,pub project_format:u32}
#[derive(Debug,Clone,Serialize)]
pub struct PresetEntry{
    pub id:String,pub pack:String,pub category:String,pub name:String,pub description:String,
    pub tags:Vec<String>,pub layers:Vec<serde_json::Value>,pub groups:Option<Vec<serde_json::Value>>,pub canvas_size:Option<u32>,
    pub background:Option<serde_json::Value>,
}

#[tauri::command]
pub fn get_document(state:State<'_,AppState>)->Result<IconDocument,String>{Ok(lock_document(&state)?.clone())}
#[tauri::command]
pub fn update_document(mut document:IconDocument,state:State<'_,AppState>)->Result<IconDocument,String>{
    document.validate().map_err(CommandError::from)?;
    document.touch();
    *lock_document(&state)?=document.clone();
    Ok(document)
}
#[tauri::command]
pub fn render_preview(app:AppHandle,state:State<'_,AppState>)->Result<String,String>{
    let document=lock_document(&state)?.clone();
    let assets=asset_root(&app)?;
    let resources=resource_root(&app)?;
    Ok(render::render_svg(&document,Some(&assets),Some(&resources)))
}
#[tauri::command]
pub fn open_project(path:String,app:AppHandle,state:State<'_,AppState>)->Result<IconDocument,String>{
    let document=match crate::portable::load_package_if_present(Path::new(&path), &app)? {
        Some(document) => document,
        None => storage::load_project(Path::new(&path)).map_err(CommandError::from)?,
    };
    *lock_document(&state)?=document.clone();
    Ok(document)
}
#[tauri::command]
pub fn save_project(path:String,document:IconDocument,state:State<'_,AppState>)->Result<String,String>{
    document.validate().map_err(CommandError::from)?;
    let target=PathBuf::from(&path);
    storage::save_project(&target,&document).map_err(CommandError::from)?;
    *lock_document(&state)?=document;
    let mut final_path=target;
    if final_path.extension().and_then(|s|s.to_str())!=Some("icstudio"){final_path.set_extension("icstudio");}
    Ok(final_path.to_string_lossy().to_string())
}

fn preset_roots(app:&AppHandle)->Vec<PathBuf>{
    let mut roots=Vec::new();
    if let Ok(cwd)=std::env::current_dir(){roots.push(cwd.join("data/presets"));}
    if let Ok(resource)=app.path().resource_dir(){roots.push(resource.join("data/presets"));}
    roots
}
#[tauri::command]
pub fn list_presets(app:AppHandle)->Result<Vec<PresetEntry>,String>{
    let mut output=Vec::new();
    for root in preset_roots(&app){
        if !root.is_dir(){continue;}
        for entry in WalkDir::new(&root).max_depth(2).into_iter().filter_map(Result::ok){
            let path=entry.path();
            if !entry.file_type().is_file()||path.extension().and_then(|s|s.to_str())!=Some("json"){continue;}
            let bytes=match fs::read(path){Ok(b)=>b,Err(_)=>continue};
            let value:serde_json::Value=match serde_json::from_slice(&bytes){Ok(v)=>v,Err(_)=>continue};
            if value.get("format").and_then(|v|v.as_str())!=Some("icon-studio-presets"){continue;}
            let pack=value.get("pack").and_then(|v|v.as_str()).unwrap_or_else(||path.file_stem().and_then(|s|s.to_str()).unwrap_or("presets"));
            let category=value.get("title").and_then(|v|v.as_str()).unwrap_or(pack);
            if let Some(presets)=value.get("presets").and_then(|v|v.as_array()){
                for preset in presets{
                    let name=preset.get("name").and_then(|v|v.as_str()).unwrap_or("Untitled");
                    let id=format!("{}/{}",pack,name.to_ascii_lowercase().replace(' ',"-"));
                    output.push(PresetEntry{
                        id,pack:pack.to_owned(),category:category.to_owned(),name:name.to_owned(),
                        description:preset.get("description").and_then(|v|v.as_str()).unwrap_or("").to_owned(),
                        tags:preset.get("tags").and_then(|v|v.as_array()).map(|a|a.iter().filter_map(|v|v.as_str().map(str::to_owned)).collect()).unwrap_or_default(),
                        layers:preset.get("layers").and_then(|v|v.as_array()).cloned().unwrap_or_default(),
                        groups:preset.get("groups").and_then(|v|v.as_array()).cloned(),
                        canvas_size:preset.get("canvas_size").and_then(|v|v.as_u64()).map(|v|v as u32),
                        background:preset.get("background").cloned(),
                    });
                }
            }
        }
        if !output.is_empty(){break;}
    }
    output.sort_by(|a,b|a.category.cmp(&b.category).then(a.name.cmp(&b.name)));
    Ok(output)
}

#[tauri::command]
pub fn list_assets(app:AppHandle)->Result<Vec<AssetEntry>,String>{
    let root=asset_root(&app)?;
    let mut result=Vec::new();
    if root.is_dir(){
        for entry in WalkDir::new(&root).max_depth(8).into_iter().filter_map(Result::ok){
            let path=entry.path();
            if !entry.file_type().is_file(){continue;}
            let ext=path.extension().and_then(|s|s.to_str()).unwrap_or("").to_ascii_lowercase();
            if !["svg","png","jpg","jpeg","bmp","ico"].contains(&ext.as_str()){continue;}
            let metadata=match path.metadata(){Ok(m)=>m,Err(_)=>continue};
            result.push(AssetEntry{
                name:path.file_stem().and_then(|s|s.to_str()).unwrap_or("Asset").replace('-'," ").replace('_'," "),
                path:path.strip_prefix(&root).unwrap_or(path).to_string_lossy().replace('\\',"/"),
                kind:ext,size_bytes:metadata.len(),category:"Imported".into(),tags:Vec::new(),
            });
        }
    }
    crate::asset_index::sync(&root,result)
}


#[tauri::command]
pub fn read_asset_text(path:String,app:AppHandle)->Result<String,String>{
    let root=asset_root(&app)?.canonicalize().map_err(|e|CommandError::Io(e).to_string())?;
    let candidate=root.join(Path::new(&path));
    let file=candidate.canonicalize().map_err(|e|CommandError::Io(e).to_string())?;
    if !file.starts_with(&root){return Err(CommandError::Asset("Asset path is outside the managed library".into()).to_string());}
    if file.extension().and_then(|value|value.to_str()).map(|value|value.eq_ignore_ascii_case("svg"))!=Some(true){
        return Err(CommandError::Asset("Only managed SVG assets can be read as text".into()).to_string());
    }
    let metadata=file.metadata().map_err(|e|CommandError::Io(e).to_string())?;
    if !metadata.is_file()||metadata.len()>5*1024*1024{
        return Err(CommandError::Asset("SVG must be a regular file no larger than 5 MB".into()).to_string());
    }
    let source=fs::read_to_string(file).map_err(|e|CommandError::Io(e).to_string())?;
    safe_svg(&source)?;
    Ok(source)
}

#[tauri::command]
pub fn import_asset(source:String,app:AppHandle)->Result<AssetEntry,String>{
    let source=PathBuf::from(source);
    let extension=source.extension().and_then(|s|s.to_str()).unwrap_or("").to_ascii_lowercase();
    if !["svg","png","jpg","jpeg","bmp","ico"].contains(&extension.as_str()){
        return Err(CommandError::Asset("Supported assets are SVG, PNG, JPEG, BMP and ICO".into()).to_string());
    }
    let metadata=source.metadata().map_err(|e|CommandError::Io(e).to_string())?;
    if !metadata.is_file()||metadata.len()>5*1024*1024{
        return Err(CommandError::Asset("Asset must be a regular file no larger than 5 MB".into()).to_string());
    }
    let root=asset_root(&app)?.join("user");
    fs::create_dir_all(&root).map_err(|e|CommandError::Io(e).to_string())?;
    let stem=source.file_stem().and_then(|s|s.to_str()).unwrap_or("asset")
        .chars().map(|c|if c.is_ascii_alphanumeric()||c=='-'||c=='_'{c}else{'-'}).collect::<String>();
    let file_name=format!("{}-{}.{}",stem.trim_matches('-'),&uuid::Uuid::new_v4().simple().to_string()[..8],extension);
    let target=root.join(file_name);
    let bytes=fs::read(&source).map_err(|e|CommandError::Io(e).to_string())?;
    // Refresh the index before checking content identity.
    let existing=list_assets(app.clone())?;
    if let Some(path)=crate::asset_index::duplicate(&asset_root(&app)?,&bytes)? {
        if let Some(entry)=existing.into_iter().find(|e|e.path==path){return Ok(entry);}
    }
    if extension=="svg"{
        let svg=String::from_utf8(bytes).map_err(|_|CommandError::Asset("SVG files must be valid UTF-8 text".into()).to_string())?;
        let clean=safe_svg(&svg)?;
        fs::write(&target,clean).map_err(|e|CommandError::Io(e).to_string())?;
    }else{
        validate_raster_asset(&extension,&bytes).map_err(|message|CommandError::Asset(message).to_string())?;
        fs::write(&target,&bytes).map_err(|e|CommandError::Io(e).to_string())?;
    }
    Ok(AssetEntry{
        name:target.file_stem().and_then(|s|s.to_str()).unwrap_or("Asset").to_owned(),
        path:format!("user/{}",target.file_name().and_then(|s|s.to_str()).unwrap_or("asset")),
        kind:extension,size_bytes:target.metadata().map(|m|m.len()).unwrap_or(0),category:"Imported".into(),tags:Vec::new(),
    })
}

#[tauri::command]
pub async fn export_file(document:IconDocument,path:String,format:String,size:u32,app:AppHandle)->Result<String,String>{
    document.validate().map_err(CommandError::from)?;
    let assets=asset_root(&app)?;
    let resources=resource_root(&app)?;
    let target=PathBuf::from(path);
    let worker_target=target.clone();
    tauri::async_runtime::spawn_blocking(move||render::write_export(&document,&worker_target,&format,size,Some(&assets),Some(&resources)))
        .await.map_err(|e|e.to_string())?
        .map_err(|e|CommandError::Render(e).to_string())?;
    Ok(target.to_string_lossy().to_string())
}
#[tauri::command]
pub fn list_fonts()->Vec<String>{
    render::system_font_families()
}

#[tauri::command]
pub fn list_font_weights(family:String)->Vec<u16>{
    render::system_font_weights(&family)
}

#[tauri::command]
pub fn app_info()->AppInfo{
    AppInfo{name:"NorthPole Icon Studio".into(),version:env!("CARGO_PKG_VERSION").into(),engine:"Rust / resvg / Tauri 2".into(),project_format:2}
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn app_info_reports_the_current_project_format() {
        assert_eq!(app_info().project_format,2);
    }

    #[test]
    fn raster_assets_require_matching_signatures_and_bounded_dimensions() {
        let mut png = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
        png.extend_from_slice(&32u32.to_be_bytes());
        png.extend_from_slice(&24u32.to_be_bytes());
        assert!(validate_raster_asset("png", &png).is_ok());

        let mut jpeg = vec![0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x18, 0x00, 0x20];
        jpeg.resize(21, 0);
        assert!(validate_raster_asset("jpeg", &jpeg).is_ok());

        let mut bmp = vec![0u8; 54];
        bmp[0..2].copy_from_slice(b"BM");
        bmp[14..18].copy_from_slice(&40u32.to_le_bytes());
        bmp[18..22].copy_from_slice(&32i32.to_le_bytes());
        bmp[22..26].copy_from_slice(&24i32.to_le_bytes());
        assert!(validate_raster_asset("bmp", &bmp).is_ok());

        let mut ico = vec![0u8; 26];
        ico[2] = 1;
        ico[4..6].copy_from_slice(&1u16.to_le_bytes());
        ico[6] = 32;
        ico[7] = 32;
        ico[10..12].copy_from_slice(&1u16.to_le_bytes());
        ico[12..14].copy_from_slice(&32u16.to_le_bytes());
        ico[14..18].copy_from_slice(&4u32.to_le_bytes());
        ico[18..22].copy_from_slice(&22u32.to_le_bytes());
        assert!(validate_raster_asset("ico", &ico).is_ok());

        let mut oversized = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
        oversized.extend_from_slice(&10_000u32.to_be_bytes());
        oversized.extend_from_slice(&10_000u32.to_be_bytes());
        assert!(validate_raster_asset("png", &oversized).unwrap_err().contains("dimensions"));
        assert!(validate_raster_asset("png", b"BMnot-a-png").is_err());
        assert!(validate_raster_asset("jpg", b"").is_err());
    }

    #[test]
    fn svg_policy_allows_standard_namespace_but_rejects_active_content(){
        assert!(safe_svg(r#"<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>"#).is_ok());
        assert!(safe_svg(r#"<svg><script>alert(1)</script></svg>"#).is_err());
        assert!(safe_svg(r#"<svg><image href="https://evil.test/a.png"/></svg>"#).is_err());
    }
}

fn user_asset_relative(path:&str)->Result<PathBuf,String>{
    let relative=Path::new(path);
    if relative.is_absolute() || relative.components().any(|part| matches!(part,std::path::Component::ParentDir)) {
        return Err("Asset path must stay inside the user asset library".into());
    }
    let mut components=relative.components();
    if components.next()!=Some(std::path::Component::Normal(std::ffi::OsStr::new("user"))) {
        return Err("Only imported user assets can be deleted".into());
    }
    let remainder=components.collect::<PathBuf>();
    if remainder.as_os_str().is_empty() {
        return Err("Choose an individual asset file".into());
    }
    Ok(remainder)
}

#[tauri::command]
pub fn delete_asset(path:String,app:AppHandle)->Result<bool,String>{
    let relative=user_asset_relative(&path)?;
    let root=asset_root(&app)?.join("user");
    let canonical_root=root.canonicalize().map_err(|error|error.to_string())?;
    let candidate=root.join(relative).canonicalize().map_err(|error|error.to_string())?;
    if !candidate.starts_with(&canonical_root) || !candidate.is_file() {
        return Err("Asset path is outside the user library or is not a file".into());
    }
    fs::remove_file(candidate).map_err(|error|error.to_string())?;
    Ok(true)
}

#[cfg(test)]
mod user_asset_path_tests {
    use super::*;

    #[test]
    fn delete_asset_path_is_limited_to_user_library() {
        assert!(user_asset_relative("user/logo.svg").is_ok());
        assert!(user_asset_relative("data/symbols/home.svg").is_err());
        assert!(user_asset_relative("../outside.svg").is_err());
        assert!(user_asset_relative("user/../../outside.svg").is_err());
        assert!(user_asset_relative("user").is_err());
    }
}

#[tauri::command]
pub fn asset_thumbnail(path:String, app:AppHandle) -> Result<Option<String>,String> {
    let assets=asset_root(&app)?;
    let resources=resource_root(&app)?;
    Ok(render::data_image(&path,Some(&assets),Some(&resources)))
}

#[tauri::command]
pub fn render_document_preview(document:IconDocument, app:AppHandle) -> Result<String,String> {
    document.validate().map_err(|e| e.to_string())?;
    let assets=asset_root(&app)?;
    let resources=resource_root(&app)?;
    Ok(render::render_svg(&document,Some(&assets),Some(&resources)))
}

#[tauri::command]
pub fn set_asset_metadata(path:String,category:String,tags:Vec<String>,app:AppHandle)->Result<(),String>{
    if category.trim().is_empty() || category.chars().count()>80 || tags.len()>20 ||
       tags.iter().any(|tag|tag.is_empty() || tag.chars().count()>40) {
        return Err("Use a category up to 80 characters and up to 20 tags of 40 characters".into());
    }
    let root=asset_root(&app)?;
    crate::asset_index::metadata(&root,&path,category.trim(),&tags)
}
