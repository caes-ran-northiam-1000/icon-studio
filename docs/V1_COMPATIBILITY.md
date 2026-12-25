# Version 1 project compatibility

The Tauri/Rust loader accepts the existing JSON-based .icstudio version 1 format. On load, it applies v2 defaults, repairs duplicate layer IDs, and upgrades the in-memory version to 2. The new writer emits the v2 representation.

## Compatibility mapping

| V1 JSON field | Rust model |
|---|---|
| format, version | Format identity and version validation |
| document.name, author, timestamps | Document metadata |
| document.canvas_size | Active artboard dimensions |
| document.background | Active artboard background fill |
| selected | Active artboard selected layer index |
| layers[].id/name/visible/locked/opacity | Layer identity and flags |
| layers[].base.shape/fill/border/padding | Base shape and style |
| layers[].overlay | Text, glyph, built-in symbol or file overlay |
| layers[].effects.shadow | Shadow values |
| layers[].effects.transform | Rotation, scale and offsets |

New v2 fields—custom path data, radial gradient metadata, stroke style, text settings, group IDs, groups, artboards and active-artboard metadata—receive documented defaults when absent in v1 files.

## Migration safety

- Missing optional v1 fields are supplied using compatibility defaults.
- Duplicate layer IDs are repaired on read.
- Unsupported project versions newer than v2 are rejected rather than silently downgraded.
- Existing user project files are not rewritten merely by opening them; they are upgraded when saved from the Tauri application.
- Project saves use a temporary file and an atomic replacement strategy.

Unknown JSON fields are tolerated by the Rust deserializer. The migration intentionally does not perform a destructive rewrite of the original Python source or its files.

## Asset references

Legacy absolute file references are not resolved by the renderer after the asset-path security hardening. Re-import those files through the managed asset importer; it copies them under application data and stores relative user/ references. Packaged symbol references use @symbols/... and bundled asset references use @bundled/.... The renderer canonicalizes all relative paths and rejects traversal and symlink escapes, so a project cannot ask the app to read arbitrary absolute files.

For true cross-machine portability, projects still need a future archive/package format that embeds linked assets and records stable relative paths. The current v2 JSON document format does not yet guarantee that an absolute external path will be available on another computer.
