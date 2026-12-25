# Icon Studio 2

A desktop icon-design application built with **Tauri 2, Rust, React, TypeScript and Vite**.

The `complete_migration_to_tauri_2` branch introduces a new native application while retaining the original PySide6/Python implementation as a compatibility reference. The new desktop runtime does not invoke Python.

## Development setup

Requirements:

- Node.js 20+
- Rust stable toolchain
- Tauri 2 system prerequisites for your operating system

Install dependencies and start the desktop application:

```bash
npm install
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

The Rust loader reads the original JSON-based `.icstudio` version 1 project format. Existing project fields, layer defaults, gradients, overlays, transforms and metadata are mapped into the Rust model. Duplicate legacy layer IDs are repaired during loading. The current writer continues to emit the version 1 JSON structure so existing user projects are not silently migrated to an undocumented format.

## Current capabilities in the Tauri branch

- Native Tauri 2 desktop shell with typed command IPC.
- React editor workspace with layer panel, inspector, canvas preview, zoom and grid.
- Layer creation, duplication, deletion, visibility and ordering.
- Shape, color, stroke, opacity, padding, transform, overlay and shadow editing.
- Direct canvas move and scale gestures.
- Built-in and user preset loading/saving.
- Local asset import and asset library.
- Project open/save, settings, recent-project tracking and recovery snapshots.
- Rust SVG and PNG rendering, plus PNG, SVG, ICO and ICNS export.
- Multi-format and multi-size export bundle command.
- Cross-platform GitHub Actions verification workflow.

## Advanced editor foundations

The current branch extends the v1 document model with custom SVG path data, radial and linear gradients, configurable stroke caps/joins/dashes, typography properties, adjacent layer groups and multiple artboards. The workspace now exposes those controls, supports grouping and reusable components, and includes platform mask previews and selectable export profiles.

Iconify search/import is wired to its public API. Imported SVG files are stored locally, while collection author and license metadata are retained in an attribution ledger. The external icon set is fetched only when the user searches or imports; it is not embedded as a remote runtime dependency.

Still outstanding before a professional release: interactive Bézier node editing, robust font discovery/shaping/embedding, group-aware snapping and selection bounds, radial-gradient editor handles, layer masks/clipping, richer blend modes, exhaustive v1 preset visual comparison, and signed platform installers. See [the migration plan](docs/TAURI_MIGRATION.md).

## License

MIT. Imported third-party icon assets retain their original attribution and license terms.
