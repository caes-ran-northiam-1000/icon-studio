use crate::{model::IconDocument,render};
use serde::Serialize;
use std::{collections::{HashMap,HashSet},fs,io::Write,path::{Path,PathBuf},sync::{Arc,Mutex,OnceLock,atomic::{AtomicBool,Ordering}}};
use serde_json::{json,Value};
use tauri::{AppHandle,Manager,Emitter};

#[derive(Debug,Serialize)]
pub struct BatchExportReport{pub written:Vec<String>,pub skipped:Vec<String>,pub failed:Vec<String>,pub cancelled:bool}

static ACTIVE_EXPORTS:OnceLock<Mutex<HashMap<String,Arc<AtomicBool>>>>=OnceLock::new();
fn active_exports()->&'static Mutex<HashMap<String,Arc<AtomicBool>>>{ACTIVE_EXPORTS.get_or_init(||Mutex::new(HashMap::new()))}
struct ExportJobCleanup{job_id:String}
impl Drop for ExportJobCleanup{
    fn drop(&mut self){if let Ok(mut jobs)=active_exports().lock(){jobs.remove(&self.job_id);}}
}

#[tauri::command]
pub fn cancel_export_batch(job_id:String)->bool{
    active_exports().lock().ok().and_then(|jobs|jobs.get(&job_id).cloned())
        .map(|flag|{flag.store(true,Ordering::Release);true}).unwrap_or(false)
}

fn safe_name(raw:&str)->String{
    let normalized=raw.trim().chars().map(|c|if c.is_alphanumeric()||c=='-'||c=='_'||c==' '{c}else{'_'})
        .collect::<String>();
    let mut name=normalized.trim_matches(|c:char|c==' '||c=='_'||c=='.')
        .split('_').filter(|part|!part.is_empty()).collect::<Vec<_>>().join("_");
    if name.is_empty(){return "icon".into();}
    let lower=name.to_ascii_lowercase();
    let reserved=matches!(lower.as_str(),"con"|"prn"|"aux"|"nul")
        || (1..=9).any(|n|lower==format!("com{n}")||lower==format!("lpt{n}"));
    if reserved{name.push_str("_icon");}
    name.chars().take(120).collect()
}
fn export_stem(base:&str,label:Option<&str>,index:usize,used:&mut HashSet<String>)->String{
    let candidate=match label{
        Some(value)=>format!("{}_{}",base,safe_name(value)),
        None=>base.to_owned(),
    };
    let mut stem=candidate.clone();
    if !used.insert(stem.to_ascii_lowercase()){
        stem=format!("{candidate}_artboard_{}",index+1);
        let mut suffix=2;
        while !used.insert(stem.to_ascii_lowercase()){
            stem=format!("{candidate}_artboard_{}_{}",index+1,suffix);
            suffix+=1;
        }
    }
    stem
}

fn supported_size(format:&str,size:u32)->bool{
    match format{
        "png"=>(16..=4096).contains(&size),
        "ico"=>[16,24,32,48,64,128,256].contains(&size),
        "icns"=>[16,32,64,128,256,512,1024].contains(&size),
        _=>false
    }
}

fn export_documents(document:&IconDocument,include_all_artboards:bool)->Vec<(Option<String>,IconDocument)> {
    let mut documents=vec![(None,document.clone())];
    if include_all_artboards {
        for board in &document.artboards {
            let mut artboard_document=document.clone();
            artboard_document.active_artboard_id=board.id.clone();
            artboard_document.active_artboard_name=board.name.clone();
            artboard_document.document.canvas_size=board.canvas_size;
            artboard_document.document.background=board.background.clone();
            artboard_document.layers=board.layers.clone();
            artboard_document.groups=board.groups.clone();
            artboard_document.selected=board.selected;
            documents.push((Some(board.name.clone()),artboard_document));
        }
    }
    documents
}

fn write_atomic(path:&Path,bytes:&[u8])->Result<(),std::io::Error>{
    let parent=path.parent().unwrap_or_else(||Path::new("."));
    fs::create_dir_all(parent)?;
    let mut temporary=tempfile::NamedTempFile::new_in(parent)?;
    temporary.write_all(bytes)?;
    temporary.as_file().sync_all()?;
    temporary.persist(path).map_err(|error|error.error)?;
    Ok(())
}

fn export_iconify_credits(
    data_root:&Path,
    output_dir:&Path,
    conflict:&str,
    referenced_assets:&HashSet<String>,
    report:&mut BatchExportReport
)->Result<(),String>{
    let source=data_root.join("iconify-attributions.json");
    if !source.is_file(){return Ok(());}
    let bytes=fs::read(&source).map_err(|error|error.to_string())?;
    let records:Vec<Value>=serde_json::from_slice(&bytes).map_err(|error|format!("Iconify attribution ledger is invalid: {error}"))?;
    // An export should carry notices only for Iconify assets actually referenced
    // by the exported artboards, not the user's entire historical import ledger.
    let records:Vec<Value>=records.into_iter().filter(|record|{
        record.get("asset_path").and_then(Value::as_str)
            .is_some_and(|path|referenced_assets.contains(path))
    }).collect();
    if records.is_empty(){return Ok(());}
    let json_path=output_dir.join("ICONIFY_ATTRIBUTIONS.json");
    match available_path(&json_path,conflict){
        Some(path)=>{
            let output=serde_json::to_vec_pretty(&records).map_err(|error|error.to_string())?;
            write_atomic(&path,&output).map_err(|error|error.to_string())?;
            report.written.push(path.to_string_lossy().to_string());
        },
        None=>report.skipped.push(json_path.to_string_lossy().to_string())
    }
    let mut notice=String::from("# Third-party icon attributions\n\nThis bundle includes icons imported from Iconify. Each icon remains subject to the license of its source collection.\n\n");
    for record in &records{
        let icon=record.get("icon_id").and_then(Value::as_str).unwrap_or("Unknown icon");
        let collection=record.get("collection_name").and_then(Value::as_str).unwrap_or("Unknown collection");
        let author=record.get("author_name").and_then(Value::as_str).unwrap_or("Unknown author");
        let title=record.get("license_title").and_then(Value::as_str).unwrap_or("License not identified");
        let spdx=record.get("license_spdx").and_then(Value::as_str).unwrap_or("NOASSERTION");
        let license_url=record.get("license_url").and_then(Value::as_str).unwrap_or("");
        let source_url=record.get("source_url").and_then(Value::as_str).unwrap_or("");
        notice.push_str(&format!("## {icon}\n\n- Collection: {collection}\n- Author: {author}\n- License: {title} ({spdx})\n"));
        if !license_url.is_empty(){notice.push_str(&format!("- License URL: {license_url}\n"));}
        if !source_url.is_empty(){notice.push_str(&format!("- Source: {source_url}\n"));}
        notice.push('\n');
    }
    let notice_path=output_dir.join("THIRD_PARTY_NOTICES.md");
    match available_path(&notice_path,conflict){
        Some(path)=>{
            write_atomic(&path,notice.as_bytes()).map_err(|error|error.to_string())?;
            report.written.push(path.to_string_lossy().to_string());
        },
        None=>report.skipped.push(notice_path.to_string_lossy().to_string())
    }
    Ok(())
}

fn available_path(path:&Path,policy:&str)->Option<PathBuf>{
    if !path.exists(){return Some(path.to_path_buf());}
    match policy{
        "skip"=>None,
        "overwrite"=>Some(path.to_path_buf()),
        _=>{
            let stem=path.file_stem().and_then(|s|s.to_str()).unwrap_or("icon");
            let ext=path.extension().and_then(|s|s.to_str()).unwrap_or("");
            for n in 2..10000{
                let candidate=path.with_file_name(if ext.is_empty(){format!("{stem}_{n}")}else{format!("{stem}_{n}.{ext}")});
                if !candidate.exists(){return Some(candidate);}
            }
            None
        }
    }
}

#[tauri::command]
pub async fn export_batch(
    document:IconDocument,directory:String,base_name:String,formats:Vec<String>,
    sizes:Vec<u32>,conflict:String,include_all_artboards:Option<bool>,use_artboard_size:Option<bool>,job_id:String,app:AppHandle
)->Result<BatchExportReport,String>{
    document.validate().map_err(|e|e.to_string())?;
    if formats.is_empty(){return Err("Choose at least one export format".into());}
    if !["rename","overwrite","skip"].contains(&conflict.as_str()){return Err("Unsupported conflict policy".into());}
    if directory.trim().is_empty(){return Err("Choose an export destination".into());}
    if job_id.trim().is_empty(){return Err("An export job ID is required".into());}
    if sizes.len()>32{return Err("Choose no more than 32 export sizes".into());}
    let data_root=app.path().app_data_dir().map_err(|e|e.to_string())?;
    let assets=data_root.join("assets");
    let resources=app.path().resource_dir().unwrap_or(std::env::current_dir().map_err(|e|e.to_string())?);
    let dir=PathBuf::from(directory);
    let name=safe_name(&base_name);
    let include_all_artboards=include_all_artboards.unwrap_or(false);
    let mut unique=Vec::new();
    for format in formats.into_iter().map(|f|f.trim().to_ascii_lowercase()){
        if !format.is_empty()&&!unique.contains(&format){unique.push(format);}
    }
    if unique.is_empty(){return Err("Choose at least one export format".into());}
    let mut unique_sizes=Vec::new();
    for size in sizes{if !unique_sizes.contains(&size){unique_sizes.push(size);}}
    if unique_sizes.is_empty(){unique_sizes.push(512);}
    let cancellation=Arc::new(AtomicBool::new(false));
    {
        let mut jobs=active_exports().lock().map_err(|_|"Export job registry is unavailable".to_owned())?;
        if jobs.contains_key(&job_id){return Err("An export with this job ID is already active".into());}
        jobs.insert(job_id.clone(),Arc::clone(&cancellation));
    }
    let cleanup=ExportJobCleanup{job_id:job_id.clone()};
    tauri::async_runtime::spawn_blocking(move||{
        let _cleanup=cleanup;
        fs::create_dir_all(&dir)?;
        let mut report=BatchExportReport{written:Vec::new(),skipped:Vec::new(),failed:Vec::new(),cancelled:false};
        let documents=export_documents(&document,include_all_artboards);
        let total=documents.len();
        let _=app.emit("studio-export-progress",json!({"jobId":job_id,"completed":0,"total":total,"label":"Preparing"}));
        let referenced_assets:HashSet<String>=documents.iter().flat_map(|(_,doc)|doc.layers.iter())
            .filter(|layer|layer.overlay.kind=="file")
            .map(|layer|layer.overlay.file_path.clone()).collect();
        let mut used_stems=HashSet::new();
        for (index,(artboard_label,artboard_document)) in documents.into_iter().enumerate() {
            if cancellation.load(Ordering::Acquire){report.cancelled=true;break;}
            let stem=export_stem(&name,artboard_label.as_deref(),index,&mut used_stems);
            for format in &unique {
                if cancellation.load(Ordering::Acquire){report.cancelled=true;break;}
                if format=="svg" {
                    let requested=dir.join(format!("{stem}.svg"));
                    match available_path(&requested,&conflict) {
                        Some(path)=>match render::write_export(&artboard_document,&path,"svg",artboard_document.document.canvas_size,Some(&assets),Some(&resources)) {
                            Ok(())=>report.written.push(path.to_string_lossy().to_string()),
                            Err(e)=>report.failed.push(format!("{}: {e}",path.display()))
                        },
                        None=>report.skipped.push(requested.to_string_lossy().to_string())
                    }
                    continue;
                }
                let supported_format=matches!(format.as_str(),"png"|"ico"|"icns");
                if !supported_format{
                    if index==0{report.failed.push(format!("Unsupported export format: {format}"));}
                    continue;
                }
                let board_sizes=if use_artboard_size.unwrap_or(false) {
                    vec![artboard_document.document.canvas_size]
                } else { unique_sizes.clone() };
                for size in &board_sizes {
                    if cancellation.load(Ordering::Acquire){report.cancelled=true;break;}
                    let supported=supported_size(format,*size);
                    if !supported{
                        if index==0{report.failed.push(format!("Unsupported {format} size: {size}px"));}
                        continue;
                    }
                    let requested=dir.join(format!("{stem}_{size}.{format}"));
                    match available_path(&requested,&conflict) {
                        Some(path)=>match render::write_export(&artboard_document,&path,format,*size,Some(&assets),Some(&resources)) {
                            Ok(())=>report.written.push(path.to_string_lossy().to_string()),
                            Err(e)=>report.failed.push(format!("{}: {e}",path.display()))
                        },
                        None=>report.skipped.push(requested.to_string_lossy().to_string())
                    }
                }
            }
            let _=app.emit("studio-export-progress",json!({"jobId":job_id,"completed":index+1,"total":total,"label":artboard_label.unwrap_or_else(|| "Main artboard".into())}));
            if report.cancelled{break;}
        }
        if cancellation.load(Ordering::Acquire){report.cancelled=true;}
        if !report.cancelled {
            if let Err(error)=export_iconify_credits(&data_root,&dir,&conflict,&referenced_assets,&mut report){
                report.failed.push(format!("Iconify attribution export: {error}"));
            }
        }
        if !report.written.is_empty(){
            let manifest=json!({
                "format":"icon-studio-export-manifest",
                "version":1,
                "generated_at":chrono::Utc::now().to_rfc3339(),
                "document":{"name":document.document.name,"author":document.document.author},
                "export":{"formats":unique,"sizes":unique_sizes,"include_all_artboards":include_all_artboards,"use_artboard_size":use_artboard_size.unwrap_or(false),"conflict_policy":conflict},
                "cancelled":report.cancelled,
                "files":report.written,
                "skipped":report.skipped,
                "failed":report.failed
            });
            let requested=dir.join("EXPORT_MANIFEST.json");
            match available_path(&requested,&conflict){
                Some(path)=>match serde_json::to_vec_pretty(&manifest).map_err(|e|e.to_string())
                    .and_then(|bytes|write_atomic(&path,&bytes).map_err(|e|e.to_string())){
                    Ok(())=>report.written.push(path.to_string_lossy().to_string()),
                    Err(error)=>report.failed.push(format!("Export manifest: {error}"))
                },
                None=>report.skipped.push(requested.to_string_lossy().to_string())
            }
        }
        Ok::<BatchExportReport,std::io::Error>(report)
    }).await.map_err(|e|e.to_string())?
      .map_err(|e|e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Artboard,IconDocument,Layer};

    #[test]
    fn duplicate_artboard_names_get_distinct_export_stems() {
        let mut used=HashSet::new();
        let first=export_stem("App",Some("Store / Home"),0,&mut used);
        let second=export_stem("App",Some("Store : Home"),1,&mut used);
        let third=export_stem("App",Some("Store / Home"),2,&mut used);
        assert_ne!(first.to_ascii_lowercase(),second.to_ascii_lowercase());
        assert_ne!(second.to_ascii_lowercase(),third.to_ascii_lowercase());
        assert_ne!(first.to_ascii_lowercase(),third.to_ascii_lowercase());
    }

    #[test]
    fn unsupported_export_sizes_are_detected_instead_of_silently_ignored() {
        assert!(supported_size("png",4096));
        assert!(!supported_size("png",8192));
        assert!(supported_size("ico",256));
        assert!(!supported_size("ico",512));
        assert!(supported_size("icns",1024));
        assert!(!supported_size("icns",24));
        assert!(!supported_size("jpeg",512));
    }

    #[test]
    fn export_selection_can_include_each_artboard() {
        let mut document=IconDocument::starter();
        let board=Artboard {
            id:"board-2".into(), name:"Store".into(), canvas_size:1024,
            background:None, selected:Some(0), layers:vec![Layer::default()], groups:Vec::new(),
        };
        document.artboards.push(board);
        let only_active=export_documents(&document,false);
        assert_eq!(only_active.len(),1);
        let all=export_documents(&document,true);
        assert_eq!(all.len(),2);
        assert_eq!(all[1].0.as_deref(),Some("Store"));
        assert_eq!(all[1].1.document.canvas_size,1024);
        assert_eq!(all[1].1.layers.len(),1);
    }
}


#[cfg(test)]
mod naming_and_attribution_tests {
    use super::*;

    #[test]
    fn export_names_are_safe_for_windows_paths() {
        assert_eq!(safe_name("CON"), "CON_icon");
        assert_eq!(safe_name("lpt3"), "lpt3_icon");
        assert_eq!(safe_name(""), "icon");
        assert_eq!(safe_name("My: icon / final"), "My_ icon _ final");
    }

    #[test]
    fn bundle_contains_structured_iconify_attribution_and_notices() {
        let data=tempfile::tempdir().unwrap();
        let output=tempfile::tempdir().unwrap();
        let records=serde_json::json!([
        {
            "icon_id":"mdi:home",
            "author_name":"Material Design Icons",
            "collection_name":"Material Design Icons",
            "license_title":"Apache License 2.0",
            "license_spdx":"Apache-2.0",
            "license_url":"https://www.apache.org/licenses/LICENSE-2.0",
            "source_url":"https://api.iconify.design/mdi/home.svg",
            "asset_path":"user/iconify-mdi-home.svg",
            "imported_at":"2026-12-25T00:00:00Z"
        },
        {
            "icon_id":"mdi:camera",
            "author_name":"Material Design Icons",
            "collection_name":"Material Design Icons",
            "license_title":"Apache License 2.0",
            "license_spdx":"Apache-2.0",
            "asset_path":"user/iconify-mdi-camera.svg"
        }]);
        fs::write(data.path().join("iconify-attributions.json"),serde_json::to_vec(&records).unwrap()).unwrap();
        let mut report=BatchExportReport{written:Vec::new(),skipped:Vec::new(),failed:Vec::new(),cancelled:false};
        let referenced=HashSet::from(["user/iconify-mdi-home.svg".to_owned()]);
        export_iconify_credits(data.path(),output.path(),"rename",&referenced,&mut report).unwrap();
        let json=fs::read_to_string(output.path().join("ICONIFY_ATTRIBUTIONS.json")).unwrap();
        let notice=fs::read_to_string(output.path().join("THIRD_PARTY_NOTICES.md")).unwrap();
        assert!(json.contains("mdi:home"));
        assert!(!json.contains("mdi:camera"));
        assert!(notice.contains("Apache-2.0"));
        assert!(notice.contains("Material Design Icons"));
        assert_eq!(report.written.len(),2);
    }
}


#[cfg(test)]
mod cancellation_tests {
    use super::*;

    #[test]
    fn cancellation_only_marks_a_registered_export_job() {
        let job_id = "unit-test-export-cancel".to_owned();
        let flag = Arc::new(AtomicBool::new(false));
        active_exports().lock().unwrap().insert(job_id.clone(), Arc::clone(&flag));

        assert!(cancel_export_batch(job_id.clone()));
        assert!(flag.load(Ordering::Acquire));
        assert!(!cancel_export_batch("unit-test-missing-export".into()));

        active_exports().lock().unwrap().remove(&job_id);
    }
}
