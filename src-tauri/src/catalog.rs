use serde::Serialize;
use serde_json::Value;
use std::{fs,path::PathBuf};
use tauri::{AppHandle,Manager};
use walkdir::WalkDir;

#[derive(Debug,Clone,Serialize)]
pub struct GlyphEntry{pub character:String,pub name:String,pub category:String,pub tags:Vec<String>}
#[derive(Debug,Clone,Serialize)]
pub struct SymbolEntry{pub name:String,pub category:String,pub path:String}

#[tauri::command]
pub fn list_glyphs(app:AppHandle)->Result<Vec<GlyphEntry>,String>{
    let root=app.path().resource_dir().map_err(|e|e.to_string())?;
    let mut candidates=vec![root.join("data/glyphs/glyphs.json")];
    if let Ok(cwd)=std::env::current_dir(){candidates.push(cwd.join("data/glyphs/glyphs.json"));}
    for path in candidates{
        if !path.is_file(){continue;}
        let bytes=fs::read(&path).map_err(|e|e.to_string())?;
        let value:Value=serde_json::from_slice(&bytes).map_err(|e|e.to_string())?;
        let entries=value.get("glyphs").and_then(Value::as_array).cloned().unwrap_or_default();
        let result=entries.into_iter().filter_map(|entry|{
            let character=entry.get("char")?.as_str()?.to_owned();
            if character.is_empty(){return None;}
            Some(GlyphEntry{
                character,
                name:entry.get("name").and_then(Value::as_str).unwrap_or("Symbol").to_owned(),
                category:entry.get("category").and_then(Value::as_str).unwrap_or("Other").to_owned(),
                tags:entry.get("tags").and_then(Value::as_array).map(|values|values.iter().filter_map(Value::as_str).map(str::to_owned).collect()).unwrap_or_default(),
            })
        }).collect();
        return Ok(result);
    }
    Ok(Vec::new())
}

#[tauri::command]
pub fn list_symbols(app:AppHandle)->Result<Vec<SymbolEntry>,String>{
    let resource_root=app.path().resource_dir().map_err(|e|e.to_string())?;
    let mut root=resource_root.join("data/symbols");
    if !root.is_dir(){
        root=std::env::current_dir().map_err(|e|e.to_string())?.join("data/symbols");
    }
    if !root.is_dir(){return Ok(Vec::new());}
    let mut result=Vec::new();
    for entry in WalkDir::new(&root).max_depth(6).into_iter().filter_map(Result::ok){
        let path=entry.path();
        if !entry.file_type().is_file()||path.extension().and_then(|s|s.to_str())!=Some("svg"){continue;}
        let relative=path.strip_prefix(&root).map_err(|e|e.to_string())?.to_string_lossy().replace('\\',"/");
        let category=PathBuf::from(&relative).parent().and_then(|p|p.file_name()).and_then(|s|s.to_str()).unwrap_or("Symbols").replace('-'," ").replace('_'," ");
        let name=path.file_stem().and_then(|s|s.to_str()).unwrap_or("Symbol").replace('-'," ").replace('_'," ");
        result.push(SymbolEntry{name,category,path:format!("@symbols/{relative}")});
    }
    result.sort_by(|a,b|a.category.cmp(&b.category).then(a.name.cmp(&b.name)));
    Ok(result)
}