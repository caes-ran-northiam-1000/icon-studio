# Icon Studio 2 architecture

```text
React + TypeScript + Vite
  ├── Editor workspace and inspector
  ├── Layer/preset/asset views
  ├── Project/export controls
  └── Typed invoke bridge
             │
             ▼
         Tauri 2 IPC
             │
             ▼
Rust application
  ├── commands/        Explicit UI-facing operations
  ├── model/           Serializable v2 document types, v1 migration and validation
  ├── render/          SVG scene construction and resvg/tiny-skia rasterization
  ├── storage/         Project load/save and migration checks
  └── session/         Settings, recents, user presets and recovery snapshots
```

## Ownership

Rust owns the canonical document state in a managed application state object. The frontend maintains an interactive copy while the user edits, then sends validated document updates through typed Tauri commands. Native project, asset and export operations are executed by Rust, and expensive batch rasterization is dispatched with Tauri's blocking task executor.

The frontend local SVG preview is a browser-only fallback. In the desktop application, the editor requests the Rust-generated SVG preview. The final exported PNG is generated from that Rust scene as well.

## Security boundary

The webview uses the dialog plugin to ask the user to choose project and asset paths. Actual file reads and writes are performed in Rust. Asset imports enforce an extension allowlist and a 5 MiB size ceiling. SVG imports reject active content, script/event handlers, entity declarations and external URL references. Capability configuration is scoped to the main window and the dialog plugin.

Before production distribution, SVG sanitization should move to a standards-aware, allowlist-based parser, path references should be constrained to managed project/library roots, and decoded image dimensions should be capped to defend against decompression bombs.

## Persistence

- Project documents: existing JSON `.icstudio` v1 representation.
- Settings: JSON in the platform app-data directory.
- Recent projects: JSON path list in app data.
- User presets: versioned JSON preset pack in app data.
- Recovery: periodic `recovery.icstudio` snapshot under app data; autosave writes are serialized and skipped when the document is clean. Closing with unsaved edits offers to preserve a final recovery snapshot before exit.
- Export bundles: generated raster/vector outputs plus EXPORT_MANIFEST.json; Iconify notices are included only for referenced imported assets.
- Imported user assets: managed app-data asset folder.

A later version can replace loose sidecar persistence with a ZIP-based portable project package and a SQLite asset/project index without changing the design model.
