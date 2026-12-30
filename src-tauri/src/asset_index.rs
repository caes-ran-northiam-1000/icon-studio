use crate::commands::AssetEntry;
use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest,Sha256};
use std::{collections::HashSet,fs,path::Path,time::UNIX_EPOCH};

fn connection(root:&Path)->Result<Connection,String>{
    let parent=root.parent().ok_or("Missing asset directory")?;
    fs::create_dir_all(parent).map_err(|e|e.to_string())?;
    let db=Connection::open(parent.join("asset-catalog.sqlite3")).map_err(|e|e.to_string())?;
    db.execute_batch("CREATE TABLE IF NOT EXISTS assets (
      path TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, size INTEGER NOT NULL,
      modified INTEGER NOT NULL, digest TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Imported',
      tags TEXT NOT NULL DEFAULT '[]'); CREATE INDEX IF NOT EXISTS asset_digest ON assets(digest);
      CREATE INDEX IF NOT EXISTS asset_category ON assets(category);").map_err(|e|e.to_string())?;
    Ok(db)
}
fn digest(bytes:&[u8])->String { format!("{:x}",Sha256::digest(bytes)) }
pub fn sync(root:&Path, entries:Vec<AssetEntry>)->Result<Vec<AssetEntry>,String>{
    let mut db=connection(root)?;
    let tx=db.transaction().map_err(|e|e.to_string())?;
    let paths:HashSet<&str>=entries.iter().map(|e|e.path.as_str()).collect();
    let old:Vec<String>={
        let mut stmt=tx.prepare("SELECT path FROM assets").map_err(|e|e.to_string())?;
        let rows=stmt.query_map([],|r|r.get(0)).map_err(|e|e.to_string())?;
        rows.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())?
    };
    for path in old { if !paths.contains(path.as_str()) {tx.execute("DELETE FROM assets WHERE path=?1",[path]).map_err(|e|e.to_string())?;} }
    for entry in &entries {
        let file=root.join(&entry.path);
        let modified=fs::metadata(&file).and_then(|m|m.modified()).ok()
            .and_then(|t|t.duration_since(UNIX_EPOCH).ok()).map(|d|d.as_millis() as i64).unwrap_or(0);
        let previous:Option<(i64,i64)>=tx.query_row("SELECT size,modified FROM assets WHERE path=?1",[&entry.path],
            |r|Ok((r.get(0)?,r.get(1)?))).optional().map_err(|e|e.to_string())?;
        if previous==Some((entry.size_bytes as i64,modified)){continue;}
        let hash=digest(&fs::read(&file).map_err(|e|e.to_string())?);
        tx.execute("INSERT INTO assets(path,name,kind,size,modified,digest) VALUES(?1,?2,?3,?4,?5,?6)
          ON CONFLICT(path) DO UPDATE SET name=excluded.name,kind=excluded.kind,size=excluded.size,
          modified=excluded.modified,digest=excluded.digest",
          params![entry.path,entry.name,entry.kind,entry.size_bytes as i64,modified,hash]).map_err(|e|e.to_string())?;
    }
    tx.commit().map_err(|e|e.to_string())?;
    let mut stmt=db.prepare("SELECT name,path,kind,size,category,tags FROM assets ORDER BY name COLLATE NOCASE").map_err(|e|e.to_string())?;
    let rows=stmt.query_map([],|r|{
        let tags:String=r.get(5)?;
        Ok(AssetEntry{name:r.get(0)?,path:r.get(1)?,kind:r.get(2)?,size_bytes:r.get::<_,i64>(3)? as u64,
          category:r.get(4)?,tags:serde_json::from_str(&tags).unwrap_or_default()})
    }).map_err(|e|e.to_string())?;
    rows.collect::<Result<Vec<_>,_>>().map_err(|e|e.to_string())
}
pub fn duplicate(root:&Path,bytes:&[u8])->Result<Option<String>,String>{
    let db=connection(root)?;
    db.query_row("SELECT path FROM assets WHERE digest=?1 LIMIT 1",[digest(bytes)],|r|r.get(0))
        .optional().map_err(|e|e.to_string())
}
pub fn metadata(root:&Path,path:&str,category:&str,tags:&[String])->Result<(),String>{
    let db=connection(root)?;
    let tags=serde_json::to_string(tags).map_err(|e|e.to_string())?;
    let changed=db.execute("UPDATE assets SET category=?1,tags=?2 WHERE path=?3",params![category,tags,path]).map_err(|e|e.to_string())?;
    if changed==0 {return Err("Asset not found".into());}
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn index_preserves_metadata_and_finds_duplicates(){
        let temp=tempfile::tempdir().unwrap();
        let root=temp.path().join("assets");fs::create_dir_all(&root).unwrap();
        fs::write(root.join("one.svg"),b"example").unwrap();
        let entry=AssetEntry{name:"one".into(),path:"one.svg".into(),kind:"svg".into(),size_bytes:7,category:"Imported".into(),tags:vec![]};
        sync(&root,vec![entry.clone()]).unwrap();
        metadata(&root,"one.svg","Navigation",&["home".into()]).unwrap();
        let result=sync(&root,vec![entry]).unwrap();
        assert_eq!(result[0].category,"Navigation");assert_eq!(result[0].tags,vec!["home"]);
        assert_eq!(duplicate(&root,b"example").unwrap(),Some("one.svg".into()));
    }
}
