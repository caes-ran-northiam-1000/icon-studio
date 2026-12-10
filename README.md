# Icon Studio

A desktop studio for designing and exporting app icons with PySide6.

## Features

- Layered icon documents with base shapes, gradients, borders and padding
- Overlays: text, Unicode glyphs, vector symbols, and imported SVG, PNG, ICO, JPG or BMP files
- 45 bundled SVG symbols across nine searchable groups
- 18 preset categories and 130 ready-to-use designs, stored as editable JSON packs
- Live preview on a transparency checkerboard
- Export to PNG, SVG, ICO and ICNS at standard app icon sizes
- Undo and redo, project save and open
- Light and dark themes

## Requirements

- Python 3.10 or newer
- PySide6 6.6 or newer

## Quick start

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
icon-studio
```

Or run without installing:

```bash
pip install -r requirements.txt
python -m icon_studio
```

## Development

```bash
make test     # run the test suite
make lint     # ruff and mypy
make build    # PyInstaller bundle
```

## Project layout

- `src/icon_studio/model/`: pure data, no Qt widgets
- `src/icon_studio/core/`: drawing and file export
- `src/icon_studio/presets/`: preset loading
- `src/icon_studio/library/`: glyph, symbol and asset catalogs
- `src/icon_studio/services/`: project files, settings, recent items
- `src/icon_studio/ui/`: windows, panels, canvas and widgets
- `data/`: preset JSON, glyph catalog, bundled fonts
- `docs/`: architecture and file format notes

See `docs/contributing.md` for how to contribute.

## License

MIT. Imported Iconify icons retain their upstream licence details in the per-user asset library’s `iconify/attribution.json`.
