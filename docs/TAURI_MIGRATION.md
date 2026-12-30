# Native Tauri 2 architecture and release gates

## Runtime decision

The Tauri 2 application is the only supported Icon Studio runtime. The former Python/PySide6 implementation and its Python packaging, dependency and test paths have been removed. Project-file compatibility is preserved at the data-format boundary: Rust reads v1 .icstudio documents and saves the current v2 representation.

## Runtime architecture

~~~text
React + TypeScript + Vite
  ├── Editing workspace and inspectors
  ├── Layers, presets, assets and export UI
  └── Typed command bridge
             │
             ▼
          Tauri 2 IPC
             │
             ▼
Rust application
  ├── model.rs        Canonical document model, v1 migration and validation
  ├── render.rs       SVG scene construction and raster/vector export
  ├── commands.rs     Native document, asset and project commands
  ├── storage.rs      Bounded project loading and atomic saving
  ├── session.rs      Settings, recents, user presets, components and recovery
  ├── export_batch.rs Multi-format, multi-size export orchestration
  └── iconify.rs      Remote search/import and attribution capture
~~~

Rust owns the canonical native document state. React maintains the interactive working copy and sends validated updates through named Tauri commands. Native dialogs choose paths; Rust performs file operations. The browser preview is a development fallback, not an alternate application runtime.

## Security boundaries

- The webview has no unrestricted filesystem access.
- Project files are size-limited, deserialized, migrated and validated before becoming native document state.
- Asset imports use an extension allowlist, file-size checks, content signatures and SVG validation.
- User asset deletion is restricted to canonical paths under the managed user-asset root.
- Export and rasterization work runs through the native backend.
- The application Content Security Policy and Tauri capability remain narrow; new native permissions require explicit review.

## Persistence

- Projects: JSON .icstudio documents, read compatibly from v1 and saved in v2.
- Settings, recents, user presets, reusable components and recovery: local application-data storage.
- Assets: managed application-data directory; packaged symbols and catalogs are bundled resources.
- Batch export: generated assets plus EXPORT_MANIFEST.json and applicable Iconify attribution notices.

The current project format does not yet embed all referenced external assets. Portable ZIP project packages and stable linked-asset remapping remain planned work.

## Verification

Every pull request targeting main or 1000 should run:

1. npm ci, frontend unit tests and a strict TypeScript/Vite production build.
2. Rust formatting verification, unit tests and Clippy.
3. Tauri native bundle build on Ubuntu, macOS and Windows.

Release candidates additionally require v1 project fixture coverage, v2 save/reopen round trips, renderer visual regression checks, SVG/raster import security tests, autosave/close recovery tests and install/launch smoke tests on all supported operating systems.

## Known product gaps

Icon Studio has a substantial icon-design workflow, but is not yet a complete general-purpose vector editor. Full Bézier control handles and compound paths, multi-object selection/marquee, group-aware snapping and precise selection bounds, clipping/masks, a composable effect stack, portable font embedding and portable project packages remain future engineering work. Code signing, macOS notarisation and release credentials must be configured in the CI environment rather than stored in source.
