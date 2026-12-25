# Icon Studio 2

A desktop icon-design application built with **Tauri 2, Rust, React, TypeScript and Vite**.

The `complete_migration_to_tauri_2` branch introduces a new native application while retaining the original PySide6/Python implementation as a compatibility reference. The new desktop runtime does not invoke Python.

## Development setup

Requirements:

- Node.js 20+
- Rust stable toolchain
- Tauri 2 system prerequisites for your operating system

Install dependencies, generate the native icon set, and start the desktop application:

```bash
npm install
npm run icons
npm run tauri -- dev
```

Build the frontend independently:

```bash
npm run build
npm test
```

Generate the native application icons once before running Rust/Tauri commands:

```bash
npm run icons
```

Run the Rust backend checks:

```bash
cargo fmt --manifest-path src-tauri/Cargo.toml --all
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
```

Generate platform app icons and create a native application bundle:

```bash
npm run icons
npm run tauri -- build
```

On Linux, install the Tauri 2 prerequisites including GTK, WebKitGTK 4.1, librsvg, a C/C++ build toolchain and the platform app-indicator development library.

## Current application structure

- `src/`: React editor, typed frontend contracts, native bridge, preview and export UI.
- `src-tauri/`: Tauri 2 host, Rust document model, validation, SVG/PNG renderer, export writers, project storage and session services.
- `data/`: existing built-in preset, glyph and symbol libraries.
- `assets/`: existing bundled asset collections.
- `src/icon_studio/`: retained Python/PySide6 v1 implementation for behavior and compatibility reference.
- `tests/`: original Python test suite; Rust and frontend tests live beside their respective projects.

## Existing project compatibility

The Rust loader reads the original JSON-based `.icstudio` version 1 project format. Existing project fields, layer defaults, gradients, overlays, transforms and metadata are mapped into the version 2 Rust model. Duplicate legacy layer IDs are repaired during loading. Saving a project upgrades it to the documented v2 structure, adding defaults for artboards, groups, richer gradients, stroke styles and expanded typography. Opening a project alone does not rewrite its source file.

## Current capabilities in the Tauri branch

- Native Tauri 2 desktop shell with typed command IPC.
- React editor workspace with layer panel, inspector, canvas preview, zoom and grid.
- Layer creation, duplication, copy/cut/paste (including intact groups), deletion, visibility and ordering.
- Shape, color, stroke, opacity, padding, transform, overlay and shadow editing, with system font discovery and native text rendering.
- Direct canvas move and scale gestures, center snapping and live alignment guides.
- Built-in and user preset loading/saving.
- Local asset import, searchable asset library and safe deletion of user-imported assets.
- Project open/save, native recent-project menu, persistent preferences, configurable autosave and recovery snapshots, plus a close-time unsaved-work safeguard that preserves a final recovery snapshot.
- Rust SVG and PNG rendering, plus PNG, SVG, ICO and ICNS export.
- Integrated multi-format and multi-size export profiles for complete, iOS, Android, macOS, Windows and web/PWA targets, including optional all-artboard export and conflict policies.
- Export manifests, collision-safe artboard filenames, explicit invalid-size reporting and attribution notices scoped to assets actually used in the exported documents.
- Cross-platform GitHub Actions verification workflow.

## Advanced editor foundations

The current branch extends the v1 document model with custom SVG path data, radial and linear gradients, configurable stroke caps/joins/dashes, typography properties, adjacent layer groups and multiple artboards. The workspace now exposes those controls, supports grouping and reusable components, includes platform mask previews and selectable export profiles, and provides direct node dragging for simple absolute move/line polygon paths. Precision coordinate editing and node insertion/removal are also available. Radial gradients expose draggable center and radius handles, while linear gradients expose draggable start/end endpoints that update the angle directly on the artboard. The Rust renderer caches the host system font database and the text inspector offers a searchable native font-family list.

The batch-export profile selector is part of the live desktop workspace and exports the current in-memory editor document (not a potentially stale copy of native state). Export bundles include EXPORT_MANIFEST.json with the selected formats, sizes, document metadata, output list and any skipped/failed items. Artboard names are normalized into collision-safe filenames, and invalid sizes are reported rather than silently omitted.

Iconify search/import is wired to its public API. Imported SVG files are XML-validated, checked for active content and external references, then stored locally. Collection author and license metadata are retained in an attribution ledger and copied into batch bundles as `ICONIFY_ATTRIBUTIONS.json` and `THIRD_PARTY_NOTICES.md`. The external icon set is fetched only when the user searches or imports; it is not embedded as a remote runtime dependency.

Still outstanding before a professional release: Bézier control-handle editing and full curve/compound-path manipulation, portable font embedding/font-package management and advanced text shaping controls, group-aware snapping and selection bounds, layer masks/clipping, richer blend modes, exhaustive v1 preset visual comparison, and signed platform installers. See [the migration plan](docs/TAURI_MIGRATION.md).

## License

MIT. Imported third-party icon assets retain their original attribution and license terms.
