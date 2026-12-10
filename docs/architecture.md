# Architecture

Icon Studio is split into layers. Each layer may import only from the layers
below it. Nothing imports upward, so there are no cycles and each layer can be
tested on its own.

    ui/          windows, panels, canvas, dialogs, theme
      │
    services/    settings, recent items, projects, user presets
      │
    library/     glyph catalog, symbols, Iconify import, asset registry
    presets/     preset loading and the PresetLibrary
      │
    core/        rendering, geometry, export, naming, undo, fonts
      │
    model/       pure data: documents, layers, styles, validation, JSON
      │
    config.py    paths and constants (standard library only)

## Layers

### model/

Plain data with no Qt widgets, so it runs without a display. `IconDocument`
holds the layer stack and emits a `Change` value to its listeners whenever it
changes. Every value type clamps or normalises itself in `__post_init__`, so an
invalid object can't be built by accident. `serialize.py` writes and reads
project files, and `validate.py` checks a file before any object is built.

### core/

The drawing and output code. `renderer.py` has one entry point,
`render_document()`, that the preview and the exporter both call. A visual fix
therefore applies everywhere. `exporter.py` writes PNG, SVG, ICO and ICNS, and
`naming.py` decides final file names when conflicts occur. `undo.py` keeps
snapshot-based history.

### presets/ and library/

`presets/` turns presets into documents. Built-in Python packs, JSON packs in
`data/presets/`, and user presets all use the same layer dictionaries and pass
the same validation. `library/` provides the lists the UI shows: glyphs,
symbols, Iconify imports and overlay assets.

### services/

Side effects behind small classes: QSettings, the recent list, saving and
autosave, and the user preset file. Each service takes its storage location as
an argument, so tests can point it at a temporary folder.

### ui/

Widgets read the document, and they change it only through `PanelBase.edit()`
or `UndoStack.transaction()`. The main window is the only place that knows
about every piece.

## Data flow

A user action follows the same path every time:

1. A widget emits a Qt signal (for example, a slider moves).
2. The panel calls `edit()`, which opens an undo transaction.
3. The transaction changes the `IconDocument`.
4. The document notifies its listeners with a `Change`.
5. The preview repaints, the layers list refreshes, and the status bar updates.

Saving and exporting read the document and never change it.

## Document swaps

New, Open and Recover all replace the open document. `MainWindow._attach()`
does each step in the same order: it moves the document subscription, resets
undo, rebinds every panel, and points the preview at the new document. Code
that holds a reference to an old document must go through `_attach()`.

## Threads

Everything runs on the GUI thread. Export and batch export call
`QApplication.processEvents()` during long batches so the window stays
responsive. A worker thread is the next step if very large batches become slow.

## Where to start reading

1. `model/document.py`, then `model/layer.py`
2. `core/renderer.py`
3. `core/exporter.py`
4. `services/project_io.py`
5. `ui/main_window.py`
