use crate::{model::IconDocument,render};
use serde::Serialize;
use std::{fs,io::Write,path::{Path,PathBuf}};
use serde_json::Value;
use tauri::{AppHandle,Manager};

#[derive(Debug,Serialize)]
pub struct BatchExportReport{pub written:Vec<String>,pub skipped:Vec<String>,pub failed:Vec<String>}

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
    report:&mut BatchExportReport
)->Result<(),String>{
    let source=data_root.join("iconify-attributions.json");
    if !source.is_file(){return Ok(());}
    let bytes=fs::read(&source).map_err(|error|error.to_string())?;
    let records:Vec<Value>=serde_json::from_slice(&bytes).map_err(|error|format!("Iconify attribution ledger is invalid: {error}"))?;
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
    sizes:Vec<u32>,conflict:String,include_all_artboards:Option<bool>,app:AppHandle
)->Result<BatchExportReport,String>{
    document.validate().map_err(|e|e.to_string())?;
    if formats.is_empty(){return Err("Choose at least one export format".into());}
    if !["rename","overwrite","skip"].contains(&conflict.as_str()){return Err("Unsupported conflict policy".into());}
    let data_root=app.path().app_data_dir().map_err(|e|e.to_string())?;
    let assets=data_root.join("assets");
    let resources=app.path().resource_dir().unwrap_or(std::env::current_dir().map_err(|e|e.to_string())?);
    let dir=PathBuf::from(directory);
    let name=safe_name(&base_name);
    let include_all_artboards=include_all_artboards.unwrap_or(false);
    let mut unique=Vec::new();
    for format in formats.into_iter().map(|f|f.to_ascii_lowercase()){
        if !unique.contains(&format){unique.push(format);}
    }
    tauri::async_runtime::spawn_blocking(move||{
        fs::create_dir_all(&dir)?;
        let mut report=BatchExportReport{written:Vec::new(),skipped:Vec::new(),failed:Vec::new()};
        let documents=export_documents(&document,include_all_artboards);
        for (artboard_label,artboard_document) in documents {
            let stem=match artboard_label {
                Some(label)=>format!("{}_{}",name,safe_name(&label)),
                None=>name.clone(),
            };
            for format in &unique {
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
                let candidates=if sizes.is_empty(){vec![512]}else{sizes.clone()};
                for size in candidates {
                    let supported=match format.as_str() {
                        "png"=>(16..=4096).contains(&size),
                        "ico"=>[16,24,32,48,64,128,256].contains(&size),
                        "icns"=>[16,32,64,128,256,512,1024].contains(&size),
                        _=>{report.failed.push(format!("Unsupported format: {format}"));false}
                    };
                    if !supported{continue;}
                    let requested=dir.join(format!("{stem}_{size}.{format}"));
                    match available_path(&requested,&conflict) {
                        Some(path)=>match render::write_export(&artboard_document,&path,format,size,Some(&assets),Some(&resources)) {
                            Ok(())=>report.written.push(path.to_string_lossy().to_string()),
                            Err(e)=>report.failed.push(format!("{}: {e}",path.display()))
                        },
                        None=>report.skipped.push(requested.to_string_lossy().to_string())
                    }
                }
            }
        }
        if let Err(error)=export_iconify_credits(&data_root,&dir,&conflict,&mut report){
            report.failed.push(format!("Iconify attribution export: {error}"));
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
        let records=serde_json::json!([{
            "icon_id":"mdi:home",
            "author_name":"Material Design Icons",
            "collection_name":"Material Design Icons",
            "license_title":"Apache License 2.0",
            "license_spdx":"Apache-2.0",
            "license_url":"https://www.apache.org/licenses/LICENSE-2.0",
            "source_url":"https://api.iconify.design/mdi/home.svg",
            "asset_path":"user/iconify-mdi-home.svg",
            "imported_at":"2026-12-25T00:00:00Z"
        }]);
        fs::write(data.path().join("iconify-attributions.json"),serde_json::to_vec(&records).unwrap()).unwrap();
        let mut report=BatchExportReport{written:Vec::new(),skipped:Vec::new(),failed:Vec::new()};
        export_iconify_credits(data.path(),output.path(),"rename",&mut report).unwrap();
        let json=fs::read_to_string(output.path().join("ICONIFY_ATTRIBUTIONS.json")).unwrap();
        let notice=fs::read_to_string(output.path().join("THIRD_PARTY_NOTICES.md")).unwrap();
        assert!(json.contains("mdi:home"));
        assert!(notice.contains("Apache-2.0"));
        assert!(notice.contains("Material Design Icons"));
        assert_eq!(report.written.len(),2);
    }
}
