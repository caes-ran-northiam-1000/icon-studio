# File formats

Icon Studio's Tauri application uses UTF-8 JSON for editable projects and preset
packs. Exported vector/raster assets are generated from the Rust rendering
engine.

| Format | Extension | Purpose |
|---|---|---|
| Project | .icstudio | Editable document with layers, groups and artboards |
| Preset pack | .json | Built-in or user-created reusable designs |
| Glyph list | .json | Searchable Unicode glyph catalog |
| Export manifest | .json | Machine-readable record of a generated export bundle |
| Vector export | .svg | Resolution-independent rendered artwork |
| Raster export | .png, .ico, .icns | Platform and application icon assets |

## Project files

A project is a JSON object with format "icon-studio" and version 2.
The active artboard is represented by the top-level document metadata, layer
stack, group list, selection and active-artboard identity. Other artboards are
stored as independent snapshots in the artboards array.

The top-level model includes:

| Key | Meaning |
|---|---|
| format, version | Format identifier and schema version |
| document | Name, author, timestamps, canvas size and optional background |
| selected | Selected layer index on the active artboard, or null |
| layers | Active artboard layer stack |
| groups | Active artboard groups and member layer IDs |
| artboards | Inactive artboard snapshots |
| active_artboard_id, active_artboard_name | Stable active-artboard identity and label |

Each artboard snapshot stores its ID, name, canvas size, optional background,
selected layer, layers and groups. The active artboard and saved artboards share
one unique ID namespace. On load, the compatibility repair pass assigns new IDs
when legacy or damaged documents contain duplicate layer, group or artboard IDs.

Layer data includes shape geometry, custom SVG path data, solid/linear/radial
fills, gradient stops, stroke settings, padding, overlays, typography, opacity,
visibility/lock state and effects. Groups retain their own visibility, lock,
opacity, transform and member IDs.

## Compatibility and limits

The loader accepts the original version 1 project shape and fills in defaults
for fields introduced by version 2. It upgrades the in-memory model to v2;
opening a file does not rewrite it. Saving writes the v2 structure. Files with a
version newer than the application supports are rejected rather than silently
downgraded.

Current safety limits include:

- Project JSON is limited to 20 MiB.
- A layer stack is limited to 200 layers.
- A project can contain at most 25 artboards including the active artboard.
- SVG path data is limited in size and segment count.
- Gradients have bounded stop counts and validated, ordered stop positions.

Colors use #RGB, #RRGGBB or #RRGGBBAA hexadecimal notation. Alpha is the
final pair of digits.

## Asset references

Imported user assets are copied into the managed application asset library and
referenced with paths such as user/mark.svg. Bundled resources use virtual
references such as @symbols/... or @bundled/....

The native renderer resolves managed, canonicalized asset locations only.
Arbitrary absolute filesystem paths are not resolved by the renderer. If an
older project contains an absolute image path, import that image through the
asset library and replace the old reference before exporting on the migrated
application.

Moving a project file does not automatically move the separately managed user
asset library. For portability across machines, keep the same user asset folder
or re-import the required assets. A future portable project-package format
will embed linked assets.

## Batch export bundles

The desktop workspace exposes export profiles for complete bundles, iOS,
Android, macOS, Windows and web/PWA. A bundle can include the active artboard
and every saved artboard, and supports rename, overwrite and skip conflict
policies.

The exporter writes EXPORT_MANIFEST.json for a non-empty bundle. The manifest
records its format/version, generation timestamp, document name/author, chosen
formats and sizes, artboard selection, conflict policy, written files, skipped
files and failures. Invalid formats and unsupported format/size combinations
are reported rather than silently disappearing from the result.

When an exported document references Iconify-imported assets, the bundle
contains ICONIFY_ATTRIBUTIONS.json and THIRD_PARTY_NOTICES.md filtered to the
imported assets actually referenced by its exported artboards. Unused items
from the user's import history are not copied into the bundle.

## Preset packs and glyph lists

Preset packs use format "icon-studio-presets" and contain pack metadata plus
a presets array. Each preset contains a name, description, tags and one or
more layers; optional groups, canvas size and background preserve richer user
designs.

Glyph lists use format "icon-studio-glyphs" and contain a glyphs array.
Each entry has a character and may include a name, category and search tags.

## Persistence

Project saves use a temporary file in the destination folder and replace the
target only after the complete serialized document has been written. Recovery
snapshots are stored in the platform application-data directory and are
separate from the user's project file. Settings, recent-project paths, user
presets, reusable components, imported assets and Iconify attribution records
are also stored in application data.
