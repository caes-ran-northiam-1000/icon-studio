# Writing preset packs

A preset is a named starting point: a list of layers plus optional canvas
size and background. A pack is a named group of presets, and its title is the
category shown in the Presets panel.

There are three ways to add presets. All of them produce the same data, and
all are checked the same way.

| Method | Where | Best for |
|---|---|---|
| JSON pack | `data/presets/*.json` | Most presets. Edit and reload, no code. |
| Python pack | `src/icon_studio/presets/*.py` | Presets that use the helper functions. |
| User preset | Saved from the Presets panel | Presets a user makes for themselves. |

Load order is built-in Python packs, then JSON packs, then user packs. A later
pack with the same `pack` id replaces the earlier one.

## JSON pack format

```json
{
  "format": "icon-studio-presets",
  "version": 1,
  "pack": "my-pack",
  "title": "My Pack",
  "presets": [
    {
      "name": "Blue Tile",
      "description": "Rounded blue tile with a white check.",
      "tags": ["blue", "status"],
      "layers": [
        {
          "name": "Tile",
          "base": {
            "shape": "rounded",
            "fill": {"color": "#5B8DEF"},
            "padding": {"amount": 0.08}
          },
          "overlay": {"kind": "symbol", "symbol": "check", "color": "#FFFFFF", "scale": 0.5}
        }
      ]
    }
  ]
}
```

### Pack fields

| Field | Required | Notes |
|---|---|---|
| `format` | yes | Must be `icon-studio-presets`. |
| `version` | yes | Must be `1`. |
| `pack` | no | Id used in preset ids. Defaults to a slug of `title`. |
| `title` | yes | Shown as the category name. |
| `presets` | yes | A list, up to 500 entries. |

### Preset fields

| Field | Required | Notes |
|---|---|---|
| `name` | yes | Up to 80 characters. Must be unique within the pack. |
| `description` | no | Shown under the dropdown. |
| `tags` | no | Lower-cased and used by search. |
| `canvas_size` | no | 16 to 2048. Applied when the preset replaces layers. |
| `background` | no | A fill object, as in the layer's `base.fill`. |
| `layers` | yes | At least one layer. |

### Layer fields

Every field is optional. Missing values use the model defaults, so you only
write what differs.

| Field | Default | Notes |
|---|---|---|
| `name` | `"Layer"` | Shown in the Layers panel. |
| `visible` | `true` | |
| `locked` | `false` | Locked layers can't be edited in the UI. |
| `opacity` | `1.0` | 0 to 1. |
| `base.shape` | `"rounded"` | `none`, `rounded`, `square`, `circle`, `squircle`, `diamond`, `hexagon`, `star`, `badge`. |
| `base.fill` | `#5B8DEF` | `{"color": "#RRGGBB", "gradient": {...}}`. |
| `base.border` | width `0` | `{"width": 0.05, "color": "#FFFFFF"}`. Width is a fraction of the icon size, up to 0.25. |
| `base.padding` | `0.08` | `{"amount": 0.1}`. Up to 0.45. |
| `overlay` | `kind: "none"` | See overlay kinds below. |
| `effects.shadow` | disabled | `enabled`, `offset_x`, `offset_y`, `blur`, `color`, `opacity`. |
| `effects.transform` | identity | `rotation` (degrees), `scale`, `offset_x`, `offset_y`. |

### Gradients

```json
"fill": {
  "color": "#5B8DEF",
  "gradient": {
    "angle": 45,
    "stops": [
      {"position": 0.0, "color": "#5B8DEF"},
      {"position": 1.0, "color": "#4338CA"}
    ]
  }
}
```

`color` should equal the first stop. It's the fallback when a renderer ignores
gradients. A gradient needs at least two stops.

### Overlay kinds

| `kind` | Extra fields | Example |
|---|---|---|
| `none` | | |
| `text` | `text` (up to 3 characters), `font_family`, `bold` | `{"kind": "text", "text": "AB"}` |
| `glyph` | `glyph` (one character) | `{"kind": "glyph", "glyph": "★"}` |
| `symbol` | `symbol`: `sparkle`, `plus`, `minus`, `cross`, `check`, `dot` | `{"kind": "symbol", "symbol": "check"}` |
| `file` | `file_path`: SVG, PNG, JPG, BMP or ICO | `{"kind": "file", "file_path": "star.svg"}` |

Every overlay also accepts `color`, `scale` (0.05 to 1), `offset_x`,
`offset_y` (each -0.5 to 0.5) and `opacity`.

File paths are relative to the asset folder, or absolute. A missing file is a
warning, and the overlay is skipped when the icon draws.

### Overlay-only layers

A layer with `"shape": "none"` draws only its overlay. Use one above a base
layer for things like a check mark on a seal:

```json
{
  "name": "Check",
  "base": {"shape": "none"},
  "overlay": {"kind": "symbol", "symbol": "check", "color": "#FFFFFF", "scale": 0.4}
}
```

## Python packs

Built-in packs use helper functions from `presets/loader.py`. Each helper
returns the same dictionary the JSON file holds:

```python
from icon_studio.presets.loader import (
    PresetPack, drop_shadow, glyph, gradient, image, layer,
    make_preset, solid, symbol, text,
)

PACK_ID = "my-pack"
TITLE = "My Pack"

PRESETS = (
    make_preset(
        "Blue Tile",
        pack=PACK_ID,
        category=TITLE,
        description="Rounded blue tile with a white check.",
        tags=("blue", "status"),
        layers=[
            layer("Tile", shape="rounded",
                  fill=gradient("#5B8DEF", "#4338CA"),
                  shadow=drop_shadow(),
                  overlay=symbol("check", "#FFFFFF", scale=0.5)),
        ],
    ),
)

PACK = PresetPack(id=PACK_ID, title=TITLE, presets=PRESETS)
```

Add the module to `BUILTIN_PACKS` in `presets/__init__.py` to load it.

## Checking a pack

Load the pack with the same code the app uses:

```python
from icon_studio.presets.loader import read_pack_file
from pathlib import Path

pack, issues = read_pack_file(Path("data/presets/my-pack.json"))
for issue in issues:
    print(issue)
```

A broken preset is skipped and reported. The rest of the pack still loads, and
the app logs each issue at startup. The validator checks each value against the
same limits the model uses, so an accepted preset always builds a document.

## Tips

- Keep one idea per preset. A user can always add more layers after applying a preset.
- Use `"padding"` to leave room for the rounded corners on small sizes.
- Prefer named tags you'd search for: `"notes"`, `"status"`, `"dark"`.
- Test each preset at 16 px. Thin strokes and small text disappear there.
