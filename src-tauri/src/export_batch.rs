use crate::{model::IconDocument,render};
use serde::Serialize;
use std::{fs,path::{Path,PathBuf}};
use tauri::{AppHandle,Manager};
use thiserror::Error;

#[derive(Debug,Serialize)]
pub struct BatchExportReport{pub written:Vec<String>,pub skipped:Vec<String>,pub failed:Vec<String>}
#[derive(Debug,Error)]
enum BatchError{
    #[error("File operation failed: {0}")]
    Io(#[from]std::io::Error),
    #[error(transparent)]
    Render(#[from]render::RenderError),
}
fn safe_name(raw:&str)->String{
    let normalized=raw.trim().chars().map(|c|if c.is_alphanumeric()||c=='-'||c=='_'||c==' '{c}else{'_'})
        .collect::<String>();
    let name=normalized.trim_matches(|c:char|c==' '||c=='_'||c=='.').to_owned();
    if name.is_empty(){"icon".into()}else{name.chars().take(120).collect()}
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
    sizes:Vec<u32>,conflict:String,app:AppHandle
)->Result<BatchExportReport,String>{
    document.validate().map_err(|e|e.to_string())?;
    if formats.is_empty(){return Err("Choose at least one export format".into());}
    if !["rename","overwrite","skip"].contains(&conflict.as_str()){return Err("Unsupported conflict policy".into());}
    let assets=app.path().app_data_dir().map_err(|e|e.to_string())?.join("assets");
    let resources=app.path().resource_dir().map_err(|e|e.to_string())?;
    let dir=PathBuf::from(directory);
    let name=safe_name(&base_name);
    let mut unique=Vec::new();
    for format in formats.into_iter().map(|f|f.to_ascii_lowercase()){
        if !unique.contains(&format){unique.push(format);}
    }
    tauri::async_runtime::spawn_blocking(move||{
        fs::create_dir_all(&dir)?;
        let mut report=BatchExportReport{written:Vec::new(),skipped:Vec::new(),failed:Vec::new()};
        for format in unique{
            if format=="svg"{
                let requested=dir.join(format!("{name}.svg"));
                match available_path(&requested,&conflict){
                    Some(path)=>match render::write_export(&document,&path,"svg",document.document.canvas_size,Some(&assets),Some(&resources)){
                        Ok(())=>report.written.push(path.to_string_lossy().to_string()),
                        Err(e)=>report.failed.push(format!("{}: {e}",path.display()))
                    },
                    None=>report.skipped.push(requested.to_string_lossy().to_string())
                }
                continue;
            }
            let candidates=if sizes.is_empty(){vec![512]}else{sizes.clone()};
            for size in candidates{
                let supported=match format.as_str(){
                    "png"=>(16..=4096).contains(&size),
                    "ico"=>[16,24,32,48,64,128,256].contains(&size),
                    "icns"=>[16,32,64,128,256,512,1024].contains(&size),
                    _=>{report.failed.push(format!("Unsupported format: {format}"));false}
                };
                if !supported{continue;}
                let requested=dir.join(format!("{name}_{size}.{format}"));
                match available_path(&requested,&conflict){
                    Some(path)=>match render::write_export(&document,&path,&format,size,Some(&assets),Some(&resources)){
                        Ok(())=>report.written.push(path.to_string_lossy().to_string()),
                        Err(e)=>report.failed.push(format!("{}: {e}",path.display()))
                    },
                    None=>report.skipped.push(requested.to_string_lossy().to_string())
                }
            }
        }
        Ok::<BatchExportReport,BatchError>(report)
    }).await.map_err(|e|e.to_string())?
      .map_err(|e|e.to_string())
}