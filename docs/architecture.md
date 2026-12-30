# Architecture

Icon Studio has one runtime architecture: a React/TypeScript interface hosted by Tauri 2, with Rust owning native document validation, rendering and persistence.

## Runtime map

~~~text
React + TypeScript
  ├── App workspace and inspectors
  ├── Layer/preset/asset browsers
  ├── Preview and export workflows
  └── Typed bridge (src/lib/bridge.ts)
             │
             ▼
          Tauri 2 IPC
             │
             ▼
Rust application
  ├── model.rs         Serializable v2 types, v1 migration and validation
  ├── commands.rs      Native UI-facing operations
  ├── render.rs        SVG scene and raster/vector output
  ├── storage.rs       Bounded project load and atomic save
  ├── session.rs       Preferences, recents, presets, components, recovery
  ├── export_batch.rs  Batch export planning and execution
  └── iconify.rs       Iconify API and attribution ledger
~~~

## Ownership

Rust owns the canonical native document state in AppState. React keeps an immediate working copy so input, gestures and selection stay responsive. Document changes are coalesced before native synchronisation; operations that replace or persist a project flush or cancel pending synchronisation before crossing the boundary.

The native Rust renderer generates the desktop preview and final export from the same document model. The browser-only local SVG renderer is a development fallback, not a second supported desktop engine.

## Boundaries

- Components in src/ render UI and coordinate interaction.
- Pure helpers in src/lib/ implement testable frontend-only transformations.
- src/contracts.ts mirrors the JSON contract consumed by the frontend.
- src/lib/bridge.ts is the only frontend entry point for native commands.
- src-tauri/src/model.rs owns canonical types, migrations and validation.
- src-tauri/src/commands.rs exposes specific operations and mediates native paths.
- src-tauri/src/render.rs owns deterministic SVG scene construction and raster/vector export.
- src-tauri/src/storage.rs and session.rs own durable local state.

## Security

The webview does not receive unrestricted filesystem or shell access. Native dialogs collect user-selected paths and Rust performs reads/writes. Project and asset inputs are size-limited and validated. SVG content is parsed and rejected when active content, event handlers or external references are present. Imported assets are kept in a managed directory and user-asset deletion verifies canonical path containment.

## Persistence

- Editable project: JSON .icstudio, currently written as version 2 and loaded compatibly from version 1.
- Settings, recent projects, user presets, reusable components and autosave recovery: local application data.
- Built-in presets, glyphs, symbols and static assets: packaged resources.
- Batch export: generated files, export manifest and applicable third-party notices.

The current JSON project format may refer to external assets. A future portable archive format should embed or remap linked assets without changing the editor's document model.
