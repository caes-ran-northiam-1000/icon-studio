# Implementation status — Tauri 2 migration branch

## Branch

- Branch: complete_migration_to_tauri_2
- Original Python/PySide6 implementation remains preserved as the v1 reference.
- The Tauri desktop application uses React, TypeScript and Rust; Python is not a runtime dependency.

## Current implementation

### Native foundation
- Tauri 2 application shell, Rust crate and restricted main-window capability.
- React/TypeScript/Vite application and typed invoke bridge.
- CI workflow targets Ubuntu, macOS and Windows.
- Packaged resources mapped into stable runtime folders for presets, glyphs, symbols and bundled assets.

### Document and rendering engine
- Version 2 Rust document model with tolerant v1 JSON deserialization and v1-to-v2 migration on load.
- Metadata, layer validation, duplicate-ID recovery and atomic project saving.
- Strict model validation for path syntax, gradient-stop order, bounded metadata, transforms, color values and layer/group relationships.
- Artboards with independent dimensions, background, layers, groups and selection.
- Adjacent layer grouping, group transform, visibility, lock and opacity.
- Custom SVG path data, solid/linear/radial fills, gradient stops, stroke cap/join/dashes and expanded typography.
- Shared SVG scene construction and resvg/tiny-skia PNG rasterization.
- PNG, SVG, ICO and ICNS output.

### Editor and content
- Redesigned workspace with canvas preview, layer list, inspector, zoom, grid and native project actions.
- Layer add, duplicate, copy/cut/paste (including intact groups), delete, lock, visibility, ordering and group operations.
- Group duplication and movement preserve group membership and remap IDs.
- Artboard create, switch, rename and delete.
- Custom path text editor with draggable polygon nodes, precision coordinate controls, node insertion/removal and open/close path controls; direct radial center/radius and linear start/end gradient handles; richer stroke and typography controls.
- Local asset import, safe deletion of user assets and browsing of packaged glyph/symbol catalogs.
- Iconify search/import with local SVG storage and collection author/license attribution.
- Reusable component save, insert and delete.
- Undo/redo, configurable periodic autosave/recovery, persistent preferences and close-time recovery protection for unsaved edits.
- Global keyboard shortcuts for document actions, editing, grouping, deletion, layer ordering and canvas zoom.
- Optional center snapping with live horizontal/vertical alignment guides; Option temporarily bypasses snapping.
- Radial gradient center/radius and linear gradient direction can be adjusted with direct artboard handles.
- Accurate unsaved-change indicator with save-race protection.
- Native app metadata reports project format v2.

### Export and packaging
- Single-target SVG, PNG, ICO and ICNS exports.
- Multi-format, multi-size batch export with rename/overwrite/skip conflict handling.
- Export profiles for complete bundles, iOS, Android, macOS, Windows and web/PWA.
- Batch export profiles are integrated into the live desktop workspace and use the current in-memory editor document.
- Batch export can include every saved artboard, deduplicates formats/sizes, prevents sanitized artboard-name collisions, and explicitly reports unsupported formats/sizes.
- Every non-empty bundle includes EXPORT_MANIFEST.json with export settings, document metadata and output/failure lists.
- Iconify attribution and third-party notices are filtered to assets referenced by the exported artboards rather than copying unrelated historical imports.
- XML-aware SVG validation is used at import time and again before renderer embedding.
- Tauri icon generation step and platform bundle configuration.

## Verification status

The earlier revision passed the full Ubuntu, Windows and macOS CI matrix. A later renderer test exposed an incorrectly escaped expected PNG signature; the assertion has been corrected to compare the eight actual PNG signature bytes. The latest source revision must complete a fresh cross-platform run before the current source can be considered verified. The current hardening pass also adds regression coverage for active/saved artboard ID collisions and export naming/size validation.

Do not treat the application as release-ready until the latest CI completes successfully, all legacy project fixtures and preset packs have been exercised, renderer visual snapshots are compared with v1, and native installers are tested on macOS, Windows and Linux.

## Remaining engineering work

- Bézier control-handle editing and complete curve/compound-path manipulation.
- Masks, clipping paths, richer blend modes and composable effects.
- Portable font embedding and font-package management; native system font discovery and rendering are implemented.
- Group-aware snapping, precise selection bounds and multi-object marquee selection.
- Portable project packages with embedded linked assets.
- Iconify licensing edge-case handling and broader catalog/collection browsing.
- Automated export visual regression fixtures and per-platform install/sign/release validation.
