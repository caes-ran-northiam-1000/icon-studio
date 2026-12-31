# Roadmap progress — branch 1000

**Specification:** next_roadmap_icon_studio.md  
**Pass date:** 2026-12-31  
**Base commit:** 6301e5ab17e4ef2a194a11c722e0b3981b2a9d0f

## Baseline

GitHub Actions run [52858101708](https://github.com/caes-ran-northiam-1000/icon-studio/actions/runs/52858101708) completed successfully on the base commit. Its Windows, macOS and Ubuntu verification jobs all reported success. This is the actual branch baseline; an earlier failed run belonged to an older commit.

The GitHub-connected workflow does not expose this session as a local checkout, so local shell commands are not being represented as run. The post-change CI matrix is the verification gate.

## Implemented in this pass

| Roadmap item | Status | Evidence in this pass |
|---|---|---|
| 01 — editor command/state layer | Partial | Multi-layer clipboard and path operations extracted into pure helpers with focused tests; App.tsx still owns most editor state/history. |
| 02 — visual regression fixtures | Partial | Deterministic browser-render fixtures and a desktop browser/native comparison viewer; no automated raster-difference threshold yet. |
| 03 — migration/recovery | Partial | Browser IndexedDB recovery with localStorage fallback, versioned snapshots, startup preview/restore/discard, and save/new-project cleanup are now implemented; versioned schema migrations, unsupported-version explanations and interrupted-write fixtures remain open. |
| 04 — command palette | Implemented | Search, command IDs, categories, disabled reasons, recent commands, shortcut hints, focus trap and restoration. |
| 05 — customizable shortcuts | Implemented | Record-key UI, collision rejection, reset, platform display, versioned settings and legacy settings reads. |
| 06 — accessibility/localization | Partial | Palette focus management, guide keyboard movement, focus-visible styles and reduced-motion handling; message catalog and second locale remain open. |
| 07 — rulers/guides/snapping | Implemented | Document-persisted normalized guides, lock/move/remove, arrow-key movement, native validation and zoom-aware edge/center snapping. Guides are excluded from artwork renderers. |
| 08 — precision transforms | Partial | Numeric position/size controls, group-aware bounds and align/distribute commands; independent non-uniform scaling and reference-point editing remain open. |
| 09 — advanced path editing | Implemented for supported path subset | Corner/smooth/symmetric nodes, handle semantics, arbitrary cubic segment split, reverse/open/close, 512-node editing and regression tests. Supported commands remain absolute M/L/C/Z. |
| 11 — advanced stroke controls | Partial | Browser and native SVG renderers now preserve a validated miter limit (1–20) with a legacy-safe default of 4; convert-to-outline and stroke alignment remain open. |
| 24 — color management/accessibility previews | Partial | Size inspection now offers approximate protanopia, deuteranopia, tritanopia and monochromacy simulations with no source/export mutation; color-space conversion and ICC-aware export remain open. |
| 13 — shared color styles | Partial | Project-persisted fill/stroke styles link to layers across artboards, propagate updates, support rename/apply/unlink/delete, detach on direct color edits, and participate in project diff/three-way merge. ICC/color-space management remains open. |
| 13 — shared color styles | Partial | Project-persisted fill/stroke styles link to layers across artboards, propagate updates, support rename/apply/unlink/delete, detach on direct color edits, and participate in project diff/three-way merge. ICC/color-space management remains open. |
| 14 — reusable component library | Partial | Browser deletion is now wired through the shared storage abstraction; version previews, usage search and instance overrides remain open. |
| 17 — SVG import and editable conversion | Partial | Added import conversion for path commands M/L/C/Z, rect, circle, ellipse, line, polygon and polyline, basic transforms, inherited styles and simple linear/radial gradients. The sanitized original is retained as a hidden fallback layer; unsupported text, filters, masks, non-uniform/skew transforms and unsupported path commands are reported. |
| 16 — asset search/tagging/organization | Partial | Category and file-kind filters, name/size/type sorting, multi-selection, bulk category/tag edits and bounded 25/50/100-row pagination with page-scoped selection are implemented across the desktop SQLite and browser IndexedDB paths; thumbnail/list modes remain open. |
| 19 — quality checker | Partial | Advisory bounds, tiny-detail, contrast and stroke-outlier checks with per-project configurable thresholds; alignment checks and dedicated color-management calibration remain open. |
| 20 — optical inspection | Partial | Common-size intrinsic SVG previews and light/dark/transparent/custom backgrounds; renderer comparison is visual, not automated pixel-diff output. |
| 21 — export presets and platform packaging | Partial | Existing platform profiles extended with saved version-1 user recipes for base filename, formats, sizes, artboard scope and conflict policy; complete folder templates and recipe manifests remain open. |
| 22 — queued export jobs and cancellation | Partial | Browser exports now accept AbortSignal checkpoints and never download an incomplete ZIP; desktop exports register cancellable job IDs, stop between artboard/format/size work, retain completed files, and return a cancelled partial report. A persistent multi-job queue and per-item retry remain open. |
| 23 — reproducible export history | Partial | A bounded local history records a canonical document fingerprint, recipe version/settings, timestamp, output location, status and output/skipped/failed paths. Reruns explicitly target the current document; immutable archived document snapshots and historical replay remain open. |
| 25 — project comparison | Partial | Stable-ID field diffs now cover layers, groups, artboards and document metadata; selective undoable restores are available for layers, groups, artboards and document fields, alongside full snapshot restore. Asset/style-level semantic diffs remain open. |
| 26 — review annotations | Partial | Project-persisted layer/artboard comments, active-artboard markers, resolve/reopen/delete, orphan retention and reattachment/move-to-active-artboard actions; threaded replies, rich formatting and collaborative comments remain open. |

| 27 — project exchange and three-way merge | Partial | Portable .icstudio package exchange remains available; the Studio now supports base/local/incoming merging of document fields, layers, groups, artboards, guides, annotations and family metadata, with conflict-by-field resolution and pre-merge safety snapshots. Cross-machine merge packaging, cloud collaboration and remote presence remain open. |

## Existing roadmap foundations retained

The base branch already contained icon-family generation, a SQLite desktop asset index and metadata, browser/local project versions, portable project packages, export profiles, batch export progress, About diagnostics and the three-platform CI workflow. This pass extends them only where stated above; their existence is not counted as newly implemented work.

## Remaining initiatives

Initiatives 10–12, 15, 17–18, 21–24, and 26–30 still need their own vertical slices and acceptance evidence; initiatives 13, 25 and 27 now have partial implementations documented above. In particular, this pass does not claim live Boolean groups, ordered effect stacks, dependency-aware kit merges, full SVG conversion for text, filters, masks and extended path commands, persistent export queue/retry, immutable archived-document replay, ICC-aware color proof, annotation threads, cloud collaboration, large-document benchmarks or an extension registry.

## Compatibility decisions

- Keep format: icon-studio and project version 2 unchanged.
- Add guides as an optional TypeScript field and a serde-defaulted Rust field; old files load with no guides.
- Keep guides outside SVG/PNG artwork rendering.
- Store shortcut overrides as a version 1 envelope; continue reading the prior unversioned settings object.
- Browser recovery uses a separate version-1 IndexedDB snapshot record with a localStorage fallback; it does not alter the project file format.
- Keep review annotations as optional project metadata, not render inputs; deleted layer/artboard anchors remain recoverable until users reattach or delete them.
- Do not change bundle identity, application data roots or existing user artwork.

## Files changed in this pass

See the commit file list. Tests are added for guide geometry, guide persistence/validation, multi-layer clipboard, shortcut sanitization, browser component deletion, Bézier editing, quality checks, size inspection and visual-render fixtures.