# Icon Studio 2

A native desktop icon-design studio built on **Tauri 2, Rust, React, TypeScript and Vite**. The application has one runtime and one supported build path: the Rust/Tauri desktop application. There is no Python application or Python runtime dependency.

## Core capabilities

- Multi-artboard icon documents with layers, reusable groups and components.
- Vector shapes, custom SVG paths, linear/radial gradients, strokes, typography, overlays and shadows.
- Direct canvas movement, precision transforms, gradient editing, Bézier corner/smooth/symmetric nodes and arbitrary segment splitting.
- Document guides, guide locking and guide-aware snapping, with separate center snapping.
- Multi-selection editing, group-preserving copy/cut/paste, alignment and distribution.
- Searchable command palette, recorded custom shortcuts and session recent actions.
- Built-in and user presets, glyphs, bundled symbols, a searchable/filterable local asset library with bulk metadata organization, and Iconify search/import with attribution records.
- Undo/redo, named project versions with selective layer restore, review annotations, recent projects, desktop autosave and browser IndexedDB recovery with preview/restore/discard.
- Advisory icon quality checks with per-project thresholds, common-size optical previews, and reusable export recipes for platform delivery; desktop browser/native-renderer comparison is available.
- Shared Rust SVG scene generation for preview and export, with PNG, SVG, ICO and ICNS output.
- Multi-format, multi-size export profiles for desktop, web and mobile targets.
- Tauri-mediated native dialogs and filesystem operations; no unrestricted filesystem access in the webview.

## Requirements

- Node.js 20 or newer
- npm (use the committed package-lock.json)
- Rust stable toolchain
- Tauri 2 system dependencies for the target operating system

On Linux, install the Tauri prerequisites, including GTK, WebKitGTK 4.1, librsvg, a C/C++ build toolchain and the platform app-indicator development package.

## Quick start

~~~bash
npm ci
npm run icons
npm run tauri -- dev
~~~

Run the web frontend in preview mode (native file operations are intentionally unavailable outside Tauri):

~~~bash
npm run dev
~~~

## Verification and production build

~~~bash
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets
npm run icons
npm run tauri -- build
~~~

The production build creates the native bundles for the current platform. GitHub Actions verifies the frontend, Rust backend and Tauri application on macOS, Windows and Linux for pushes and pull requests targeting main or 1000.

## Repository layout

- src/: React/TypeScript editor, contracts, native bridge, local preview and export workflow.
- src-tauri/: Tauri 2 host, Rust document model, validation, renderer, storage, session and export commands.
- data/: versioned built-in preset packs, glyph catalog, symbol SVGs and starter project.
- assets/: bundled asset collections.
- docs/: architecture, project format, compatibility and contribution guidance.

## Project compatibility

The Rust loader accepts the existing JSON-based .icstudio version 1 project format, supplies version 2 defaults, repairs duplicate legacy IDs and validates the upgraded document. Opening a project does not rewrite its source file; saving from Icon Studio writes the current version 2 format. See docs/V1_COMPATIBILITY.md.

## Security and data ownership

The webview communicates with the native host through an explicit typed command bridge. Rust validates project documents, confines imported assets to managed application-data locations, validates SVG content before rendering, and writes project/session data through native filesystem operations. Export and recovery data remain local unless the user chooses a destination.

## License

MIT. Imported third-party icon assets retain their original attribution and license terms.
