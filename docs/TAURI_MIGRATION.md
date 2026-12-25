# Tauri 2 migration — Phases 0–4

## Baseline audited

The v1 application is a modular PySide6 desktop program. Its document model is mostly plain Python, but the rendering engine, geometry, font measurement, SVG/raster caches, settings and autosave scheduling are coupled to Qt. Export and batch export run on the GUI thread. The canvas is principally a preview and layer-picking surface rather than a full vector editor.

Existing reusable behavior and content:

- JSON-based `.icstudio` v1 documents with metadata, selected layer, canvas, layers, fill/gradient, border, padding, overlay, shadow and transform values.
- Model validation and atomic project saving.
- Layer selection, visibility, locking, duplication, ordering and snapshot undo.
- One shared renderer for preview and export.
- PNG, SVG, ICO and ICNS export, batch planning and collision policies.
- Built-in and user preset packs, glyph catalog, SVG symbols, imported assets and Iconify attribution records.
- Settings, recent lists, autosave and recovery.
- Preset and symbol data under `data/` and user asset data outside the application bundle.

The original implementation remains in `src/icon_studio/` for reference. No Python interpreter is required by the Tauri runtime.

## Phase 1 — Tauri 2 foundation

Implemented:

- React 18, TypeScript, Vite and Tauri 2 project scaffolding.
- Rust application crate and desktop entry point.
- Tauri window configuration and a restricted main-window capability.
- Typed invoke bridge and explicit native commands.
- Frontend/backend document contract.
- Three-platform GitHub Actions workflow for frontend, Rust and Tauri builds.

The bridge exposes only named application operations. The webview does not receive unrestricted filesystem access; native dialogs and Rust commands mediate project and asset operations.

## Phase 2 — Rust domain and graphics foundation

Implemented:

- Serde-backed Rust document model compatible with the v1 JSON field layout.
- Document validation for dimensions, IDs, colors, gradients, shapes, overlays, opacity, transforms and effects.
- Duplicate legacy ID repair.
- Shared Rust SVG scene renderer used by preview and raster export.
- Vector shape output for rounded rectangle, square, circle, squircle, diamond, hexagon, star and badge.
- Solid and linear-gradient fills, basic strokes, transforms, text/glyph/symbol/file overlays and shadow filter.
- resvg/tiny-skia PNG rasterization.
- ICO and ICNS container writers.

Still requiring dedicated engineering in later work: a full path/node geometry engine, robust font discovery and shaping/embedding, color-managed raster pipelines, conic/radial gradients, composable effect stacks and pixel-perfect parity snapshots over the entire legacy preset corpus.

## Phase 3 — Existing-feature migration

Implemented foundations:

- v1 project load/save and tolerant serde defaults.
- Project validation and duplicate layer ID recovery.
- Atomic save strategy.
- Built-in JSON preset discovery and user preset storage.
- Local asset import with size/extension checks and conservative SVG safety filtering.
- Settings persistence, recent-project tracking and autosave/recovery snapshots.
- Rust single export and background multi-format/multi-size export.
- PNG, SVG, ICO and ICNS format support.

Parity work still worth extending: Iconify network import and license metadata, glyph catalog browsing, packaged project assets, batch export from multiple source projects, missing-asset repair UI and automated validation of every preset pack and imported asset.

## Phase 4 — Frontend redesign foundation

Implemented:

- Purpose-built dark creative workspace with tool rail, workspace panel, central checkerboard artboard and contextual inspector.
- Layer list, object visibility, ordering, duplication and deletion.
- Shape, fill, stroke, opacity, geometry, overlay and basic effects controls.
- Canvas move/scale gestures, zoom and grid.
- Built-in and user preset browser.
- Asset import/library view.
- Project actions, export-target selection and export-bundle entry point.
- Keyboard shortcuts for save, undo, redo and delete.

The canvas is an initial editor foundation; it is not yet a complete Illustrator/Figma-class vector editor. Direct selection/node editing, pen curves, marquee and hit-testing, snapping/guides, selection transforms for groups, artboard management, masks and a full text editor remain explicit future deliverables.

## Release gates

The implementation is not considered release-verified until CI has successfully built the frontend and Rust backend on macOS, Windows and Linux; v1 fixture projects round-trip; preview and export visual snapshots agree; assets are validated; recovery is tested; and a native installer has been exercised on each target platform.
