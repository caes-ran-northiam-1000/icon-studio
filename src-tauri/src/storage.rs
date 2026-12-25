use crate::model::{IconDocument, ModelError};
use std::{fs, io::Write, path::{Path, PathBuf}};
use thiserror::Error;

const MAX_PROJECT_BYTES: usize = 20 * 1024 * 1024;

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("File operation failed: {0}")]
    Io(#[from] std::io::Error),
    #[error("Project JSON is invalid: {0}")]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Model(#[from] ModelError),
    #[error("Project files cannot exceed 20 MB")]
    TooLarge,
}

pub fn load_project(path: &Path) -> Result<IconDocument, StorageError> {
    if fs::metadata(path)?.len() > MAX_PROJECT_BYTES as u64 {
        return Err(StorageError::TooLarge);
    }
    let bytes = fs::read(path)?;
    if bytes.len() > MAX_PROJECT_BYTES { return Err(StorageError::TooLarge); }
    let mut document: IconDocument = serde_json::from_slice(&bytes)?;
    document.repair_duplicate_ids();
    document.version = 2;
    document.validate()?;
    Ok(document)
}

pub fn save_project(path: &Path, document: &IconDocument) -> Result<(), StorageError> {
    document.validate()?;
    let mut target = PathBuf::from(path);
    if target.extension().and_then(|s| s.to_str()) != Some("icstudio") {
        target.set_extension("icstudio");
    }
    let parent = target.parent().unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(parent)?;
    let bytes = serde_json::to_vec_pretty(document)?;
    if bytes.len() > MAX_PROJECT_BYTES { return Err(StorageError::TooLarge); }

    // NamedTempFile::persist atomically replaces an existing destination on
    // supported platforms, including Windows; a failed write preserves it.
    let mut temporary = tempfile::NamedTempFile::new_in(parent)?;
    temporary.write_all(&bytes)?;
    temporary.as_file().sync_all()?;
    temporary.persist(&target).map_err(|error| error.error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;


    #[test]
    fn oversized_project_files_are_rejected_before_deserialization() {
        let temp=tempfile::tempdir().unwrap();
        let path=temp.path().join("oversized.icstudio");
        let file=fs::File::create(&path).unwrap();
        file.set_len(MAX_PROJECT_BYTES as u64+1).unwrap();
        assert!(matches!(load_project(&path),Err(StorageError::TooLarge)));
    }

    #[test]
    fn project_round_trip_preserves_document() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("round-trip.icstudio");
        let doc = IconDocument::starter();
        save_project(&path, &doc).unwrap();
        let restored = load_project(&path).unwrap();
        assert_eq!(restored, doc);
    }

    #[test]
    fn saving_replaces_an_existing_project() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("replace.icstudio");
        let mut first = IconDocument::starter();
        save_project(&path, &first).unwrap();
        first.document.name = "Updated".into();
        save_project(&path, &first).unwrap();
        assert_eq!(load_project(&path).unwrap().document.name, "Updated");
    }

    #[test]
    fn project_loader_repairs_duplicate_v1_ids() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("duplicate.icstudio");
        let mut doc = IconDocument::starter();
        doc.layers.push(doc.layers[0].clone());
        doc.layers[1].id = doc.layers[0].id.clone();
        fs::write(&path, serde_json::to_vec(&doc).unwrap()).unwrap();
        let loaded = load_project(&path).unwrap();
        assert_ne!(loaded.layers[0].id, loaded.layers[1].id);
    }
}