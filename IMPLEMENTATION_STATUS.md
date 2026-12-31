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

## Roadmap implementation update — 2026-12-31

This branch now also includes:

- Searchable command palette with stable command IDs, disabled reasons, shortcut hints, session recent commands, keyboard focus trapping and focus restoration.
- Recorded shortcut rebindings with conflict rejection, versioned persistence and compatibility reads for existing unversioned settings.
- Multi-selection copy/cut/paste that preserves grouped layers and group transforms, plus group-aware picking, marquee selection, alignment and distribution.
- Bézier corner/smooth/symmetric node modes, mode-aware handle movement, arbitrary segment splitting, reverse direction and a 512-node editing cap.
- Document guides with lock/move/remove controls, keyboard movement, normalized v2 persistence, native validation and zoom-aware guide snapping.
- Advisory quality checks for off-canvas geometry, tiny details, low contrast and outlier stroke widths, with per-project dismissals and configurable per-project thresholds.
- Size-specific optical preview samples and a browser/native comparison surface; the comparison blend is a review aid, not a pixel-diff certification.
- Browser reusable-component deletion, bringing component management in line with the desktop storage path.
- Asset-library category/type filtering, name/size/type sorting, multi-selection, page-scoped selection, persistent cross-page selection and bounded 25/50/100-row pagination across the existing SQLite/IndexedDB storage paths.
- Browser recovery snapshots using IndexedDB with localStorage fallback, an explicit recovery-candidate preview, restore/discard choices and cleanup on save/new project.
- Project-level review annotations anchored to layers or artboards, with canvas markers, resolve/reopen, orphan retention, reattachment and deletion.
- Stable-ID project comparison across layer/group/artboard/document-field changes, with targeted snapshot restores for each supported entity type.
- Three-way local project merge using a saved common base, current working copy and incoming revision; independent field edits combine automatically, conflicting edits require explicit choices, and a pre-merge safety snapshot is saved.
- User-defined version-1 export recipes persisted locally with file name, supported platform sizes, formats, artboard scope and conflict handling.
- Cooperative export cancellation in browser and Tauri desktop workflows, including job IDs, progress scoping, native cancellation checkpoints, partial-result reporting and cancellation-safe ZIP download behavior.
- A validated per-layer stroke miter limit with a legacy-compatible default, shared by browser SVG previews and native Rust rendering.
- Approximate protanopia/deuteranopia/tritanopia/monochromacy preview simulations in size inspection; source artwork and export output are untouched.
- Editable SVG import for common paths and primitives with basic transforms and gradients, unsupported-feature reporting and a retained hidden original-source fallback. The native text-read command is confined to sanitized SVG assets under the managed library.
- Bounded local export history with canonical document fingerprints, recipe/settings versions, timestamps, output locations and per-file results; rerun is explicitly against the current document, while archived snapshots are not retained.

These are additive changes to the existing v2 model. Older v1 and v2 projects default to an empty guide list; guides remain editor-only and are ignored by artwork renderers.

## Remaining roadmap work

This is a substantial foundation/precision/production pass, not a claim that all 30 future initiatives are finished. The remaining major initiatives are non-destructive Boolean groups; ordered effect stacks and masks; richer component overrides and family matrices; complete SVG conversion for text, filters, masks and advanced paths; dependency-aware portable kit merges; a persistent export scheduler with per-item retries and immutable archived snapshots; ICC-aware color proof; threaded annotations; cloud collaboration; large-document virtualization/measurement; and a local feedback/extension registry. Also open are a full localization catalog, broader command-provider/history extraction, object/grid snapping and automated cross-renderer pixel-diff thresholds.
## Release verification

A fresh CI run on the current branch is the release gate. Release candidates must pass the complete macOS, Windows and Linux matrix; v1 fixture compatibility and v2 round-trip tests; renderer/export visual regression checks; SVG/raster import validation; recovery and project-save race tests; and native installer smoke tests on each supported platform. Signing, notarisation and distribution credentials are environment-specific and are not committed to this repository.
