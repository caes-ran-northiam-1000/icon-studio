# Icon Studio

A desktop studio for designing and exporting app icons with PySide6.

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Usage](#usage)
- [Project Layout](#project-layout)
- [Development](#development)
- [License](#license)
- [Contributing](#contributing)

## Overview

Icon Studio is a professional desktop application for designing and exporting app icons. Built with PySide6, it provides a comprehensive icon design workflow with layered documents, extensive preset library, and export to multiple formats.

### Key Characteristics

- **Layered documents**: Base shapes, gradients, borders, and padding
- **Extensive overlays**: Text, Unicode glyphs, vector symbols, imported SVG/PNG/ICO/JPG/BMP
- **Bundled assets**: 45 SVG symbols across 9 searchable groups
- **Preset library**: 18 categories with 130 ready-to-use designs
- **Multiple exports**: PNG, SVG, ICO, ICNS at standard app icon sizes
- **Professional features**: Undo/redo, project save/open, live preview

## Features

### Document Layers

- **Base shapes**: Circle, square, rounded rectangle
- **Gradients**: Linear and radial gradients with multiple stops
- **Borders**: Configurable border width and color
- **Padding**: Adjustable padding for perfect spacing

### Overlays

- **Text**: Custom text with font selection
- **Unicode glyphs**: Emoji and special characters
- **Vector symbols**: 45 bundled SVG symbols
- **Imported files**: SVG, PNG, ICO, JPG, BMP support

### Preset Library

- **18 categories**: Organized by style (minimal, flat, 3D, etc.)
- **130 designs**: Ready-to-use editable JSON packs
- **Searchable**: Find presets by name or style

### Export Options

- **PNG**: Multiple sizes (16x16 to 1024x1024)
- **SVG**: Vector format for scalability
- **ICO**: Windows icon format
- **ICNS**: macOS icon format

### Interface

- **Live preview**: Real-time preview on transparency checkerboard
- **Undo/redo**: Full history support
- **Project save**: Save and open projects
- **Themes**: Light and dark themes

## Requirements

- **Python**: 3.10 or newer
- **PySide6**: 6.6 or newer

## Installation

### From Source

```bash
cd icon_studio
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
icon-studio
```

### Runtime Only

```bash
pip install -r requirements.txt
python -m icon_studio
```

## Quick Start

### Launch the Application

```bash
icon-studio
```

Or with Python:

```bash
python -m icon_studio
```

### Create an Icon

1. Choose a base shape from the toolbar
2. Add colors, gradients, or borders
3. Add overlays (text, symbols, or import images)
4. Preview in real-time
5. Export to your desired format

### Use Presets

1. Open the Presets panel
2. Browse categories or search
3. Select a preset to load
4. Customize as needed
5. Export your design

## Usage

### Document Creation

- **New Document**: File → New or Ctrl+N
- **Save Project**: File → Save or Ctrl+S
- **Open Project**: File → Open or Ctrl+O

### Layer Management

- **Add Layer**: Use the toolbar to add base shapes or overlays
- **Edit Layer**: Select a layer in the panel and adjust properties
- **Delete Layer**: Select and press Delete
- **Reorder Layers**: Drag layers to change z-order

### Export

1. Click Export in the toolbar
2. Select format (PNG, SVG, ICO, ICNS)
3. Choose sizes (for PNG/ICO/ICNS)
4. Select output location
5. Click Export

## Project Layout

```
icon_studio/
├── src/icon_studio/
│   ├── model/           # Pure data, no Qt widgets
│   ├── core/            # Drawing and file export
│   ├── presets/         # Preset loading
│   ├── library/         # Glyph, symbol and asset catalogs
│   ├── services/        # Project files, settings, recent items
│   └── ui/              # Windows, panels, canvas and widgets
├── data/                # Preset JSON, glyph catalog, bundled fonts
├── docs/                # Architecture and file format notes
├── tests/               # Test suite
├── pyproject.toml       # Project configuration
├── requirements.txt      # Runtime dependencies
└── requirements-dev.txt  # Development dependencies
```

### Module Breakdown

| Module | Purpose |
|--------|---------|
| `model/` | Immutable data structures for icons, layers, colors |
| `core/` | Drawing logic, export to PNG/SVG/ICO/ICNS |
| `presets/` | Load and manage preset JSON packs |
| `library/` | Symbol catalog, glyph registry, asset management |
| `services/` | Project file I/O, settings persistence, recent items |
| `ui/` | Main window, panels, canvas, widgets |

## Development

### Run Tests

```bash
make test
```

### Lint

```bash
make lint
```

This runs ruff and mypy.

### Build

```bash
make build
```

Creates a PyInstaller bundle.

### Documentation

See `docs/contributing.md` for how to contribute.

## License

MIT. See [LICENSE](LICENSE).

Imported Iconify icons retain their upstream licence details in the per-user asset library's `iconify/attribution.json`.

## Contributing

See `docs/contributing.md` for contribution guidelines.

### Quick Contribution Steps

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests and linting
5. Submit a pull request
