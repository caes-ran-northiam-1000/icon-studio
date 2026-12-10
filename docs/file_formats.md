# File formats

Icon Studio uses three JSON formats. All are plain UTF-8 text, so you can read
them, diff them and keep them in version control.

| Format | Extension | Written by | Read by |
|---|---|---|---|
| Project | `.icstudio` | Save, autosave | Open, Recover, Batch export |
| Preset pack | `.json` | Built-in packs, Export presets, `preset_store` | Preset library |
| Glyph list | `.json` | You | Glyph catalog |

## Project files (`.icstudio`)

A project holds one icon: its canvas, background, layers and metadata.

```json
{
  "format": "icon-studio",
  "version": 1,
  "document": {
    "name": "My App Icon",
    "author": "Jane",
    "created_at": "2026-12-06T08:00:00+00:00",
    "modified_at": "2026-12-06T08:20:00+00:00",
    "canvas_size": 512,
    "background": null
  },
  "selected": 0,
  "layers": [
    {
      "id": "3f1c9a0e5b7d4c2e8a6f1d0b9c8e7f6a",
      "name": "Base",
      "visible": true,
      "locked": false,
      "opacity": 1.0,
      "base": {
        "shape": "rounded",
        "fill": {
          "color": "#5B8DEF",
          "gradient": {
            "angle": 45,
            "stops": [
              {"position": 0.0, "color": "#5B8DEF"},
              {"position": 1.0, "color": "#4338CA"}
            ]
          }
        },
        "border": {"width": 0.0, "color": "#FFFFFF"},
        "padding": {"amount": 0.08}
      },
      "overlay": {"kind": "none"},
      "effects": {
        "shadow": {
          "enabled": true, "offset_x": 0.0, "offset_y": 0.03,
          "blur": 0.05, "color": "#000000", "opacity": 0.3
        },
        "transform": {"rotation": 0.0, "scale": 1.0, "offset_x": 0.0, "offset_y": 0.0}
      }
    }
  ]
}
```

### Top level

| Key | Type | Required | Notes |
|---|---|---|---|
| `format` | text | yes | Must be `icon-studio`. |
| `version` | whole number | yes | `1`. Files from a newer version are refused. |
| `document` | object | no | Metadata and canvas. Missing keys use defaults. |
| `selected` | whole number or `null` | no | Index of the selected layer. Must match a layer. |
| `layers` | list | no | Bottom layer first. Up to 200 layers. |

Any other top-level key is kept as a warning and ignored.

### `document`

| Key | Range or type | Default |
|---|---|---|
| `name` | text, up to 120 characters | `"Untitled icon"` |
| `author` | text, up to 200 characters | `""` |
| `created_at`, `modified_at` | ISO 8601 text | set on save |
| `canvas_size` | 16 to 2048 | `512` |
| `background` | fill object or `null` | `null` |

### Layers

The layer fields match the preset layer fields in `docs/presets.md`, with one
addition: `id`, a unique text identifier. A duplicate id is a warning, and the
loader assigns a new one.

### Colours

Colours are `#RGB`, `#RRGGBB` or `#RRGGBBAA`, in hex. Alpha is the last pair.
Loaded colours are saved in upper case.

### Image and SVG asset paths

A `file` overlay's `file_path` may use one of three forms:

- A normal relative path such as `user/mark.svg` is resolved against the
  per-user asset library (`<Icon Studio data folder>/assets`). Imported files
  are copied there, so their original download or desktop location is not
  required after import.
- `@symbols/shapes/star-outline.svg` points into the application's bundled
  `data/symbols/` library. `@bundled/...` points into the bundled `assets/`
  directory. These virtual paths remain stable in source, wheel and frozen
  installations; they do not expose PyInstaller's temporary extraction path.
- An absolute path remains supported for compatibility with older projects
  and intentionally external resources.

The validator also checks legacy project-folder-relative paths. Moving a
project file does not automatically copy its user-library assets; use the
same Icon Studio user data folder or import the overlay file on the new
machine.

### Writing

Saves write to a temporary file in the same folder, then replace the target
in one step. A crash during a save leaves the previous file intact. Temporary
files start with `.tmp-` and are cleaned up on failure.

### Autosave files

Autosaves are project files in the user data folder, named after the editing
session. Each has a `.meta.json` sidecar:

```json
{
  "session": "9b2e...",
  "name": "My App Icon",
  "original": "/Users/jane/Icons/my-app.icstudio",
  "saved_at": "2026-12-06T08:20:00+00:00"
}
```

Autosaves are removed on a successful save, and when the user discards
changes. Stale autosaves are pruned after 50 files are kept.

## Preset packs (`.json`)

```json
{
  "format": "icon-studio-presets",
  "version": 1,
  "pack": "geometric",
  "title": "Geometric",
  "presets": [
    {
      "name": "Flat Circle",
      "description": "A single flat sky-blue circle.",
      "tags": ["flat", "circle"],
      "layers": [
        {"name": "Base", "base": {"shape": "circle", "fill": {"color": "#0EA5E9"}}}
      ]
    }
  ]
}
```

Full field lists are in `docs/presets.md`. The user's own presets are kept in
one file, `my-presets.json`, in the user preset folder, using this same format.
Before any rewrite, the app copies an invalid file to `my-presets.bak.json`.

## Glyph lists (`.json`)

```json
{
  "format": "icon-studio-glyphs",
  "version": 1,
  "glyphs": [
    {"char": "★", "name": "Star", "category": "Shapes", "tags": ["favorite"]}
  ]
}
```

| Key | Required | Notes |
|---|---|---|
| `char` | yes | Exactly one character. |
| `name` | no | Defaults to the Unicode character name. |
| `category` | no | Defaults to `Other`. |
| `tags` | no | Lower-cased and used by search. |

A file entry with a character already in the built-in list replaces it.

## Compatibility rules

- A newer `version` is refused with a message. An older one loads, and missing
  keys take their defaults.
- Unknown keys are ignored with a warning, so one app version can open files
  written by a slightly newer one.
- Changing the meaning of an existing key requires a new `version` number and
  a migration in `model/serialize.py`.

## Validation

`model/validate.py` checks every file before any object is built. Problems are
reported with a JSON path, such as `$.layers[2].base.fill.color`, and each is
either an error (the file won't open) or a warning (it opens, and the problem
is shown to the user).
