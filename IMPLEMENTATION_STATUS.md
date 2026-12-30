# Implementation status — Icon Studio 2

## Supported runtime

Icon Studio is a **Tauri 2 desktop application** built with React, TypeScript and Rust. The previous Python/PySide6 application, its dependencies, tests and packaging path have been removed from this branch. There is one canonical frontend/backend contract and one supported native release process.

## Implemented

### Desktop and application foundation
- Tauri 2 shell, Rust application crate and restricted main-window capability.
- React/TypeScript/Vite workspace and typed Tauri invoke bridge.
- Packaged resources for presets, glyphs, symbols and bundled assets.
- Cross-platform CI for frontend tests/build, Rust tests/lint and native Tauri builds.

### Document model and renderer
- Version 2 document model with tolerant loading of v1 .icstudio JSON.
- Model validation, duplicate-ID repair, group/artboard relationship checks and atomic project persistence.
- Multiple artboards, adjacent layer groups, group transforms and reusable component records.
- Custom SVG path data, solid/linear/radial fills, gradient stops, stroke cap/join/dashes and extended typography.
- Shared Rust SVG scene generation and resvg/tiny-skia PNG rendering.
- PNG, SVG, ICO and ICNS writers.

### Editor workflow
- Unified title/action bar, tool rail, searchable workspace panel, central artboard and contextual inspector.
- Layer creation, selection, duplication, copy/cut/paste, deletion, lock/visibility, grouping and ordering.
- Shape, fill, stroke, geometry, overlay, typography, group and shadow controls.
- Canvas move/scale gestures, middle-button panning, cursor-anchored wheel zoom, view reset, grid, center snapping and live guides.
- Direct polygon node and gradient handle editing.
- Built-in/user presets, glyphs, bundled symbols, local asset library and Iconify import with attribution.
- Project open/save, recent-project list, undo/redo, keyboard shortcuts, autosave/recovery and close-time recovery protection.
- Export target selection, configurable batch profiles, all-artboard export, conflict handling, output manifests and scoped third-party notices.

## Current engineering focus

The application is functionally broad, but should not be described as an Illustrator/Figma replacement. Important next capabilities include full Bézier control-handle and compound-path editing, marquee/multi-object selection, group-aware snapping and selection bounds, clipping/masks, a composable effect stack, portable font embedding and ZIP-based portable project packages with linked assets.

## Release verification

A fresh CI run on the current branch is the release gate. Release candidates must pass the complete macOS, Windows and Linux matrix; v1 fixture compatibility and v2 round-trip tests; renderer/export visual regression checks; SVG/raster import validation; recovery and project-save race tests; and native installer smoke tests on each supported platform. Signing, notarisation and distribution credentials are environment-specific and are not committed to this repository.
