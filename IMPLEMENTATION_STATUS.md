# Implementation status — Tauri 2 migration branch

## Branch and baseline

- Branch: `complete_migration_to_tauri_2`
- Base: the audited `main` tip at migration start.
- Original Python/PySide6 source is retained as the v1 reference implementation.

## Implemented in this migration pass

- Tauri 2 + React + TypeScript + Vite desktop foundation.
- Rust document model, validation, v1 JSON project load/save and duplicate-ID repair.
- Rust SVG scene renderer and resvg/tiny-skia PNG rasterization.
- SVG, PNG, ICO and ICNS output paths.
- Native settings, recent-projects, recovery snapshots and user preset services.
- Built-in JSON preset discovery and asset import/list operations.
- Redesigned React editor shell, layer panel, inspector, preview, direct transform gestures, preset/asset views and export controls.
- Batch multi-format/multi-size export command and UI entry point.
- Frontend preview tests and cross-platform GitHub Actions workflow.

## Verification status

The source and repository structure were audited and the migration files were prepared on this branch. A successful local Rust compile, TypeScript production build, test run, or native platform bundle is **not claimed** here. The GitHub Actions workflow is the required first verification gate; any compiler, type-checker or platform build failures must be fixed before declaring Phases 1–4 release-ready.

## Deliberately not complete

Arbitrary Bézier path/node editing, grouped scene graph, masks, multiple artboards, full text shaping/font embedding, complete Iconify license/attribution import parity, project-package asset bundling, color management, advanced blend/effect stacks and polished platform-specific icon templates remain future implementation work.
