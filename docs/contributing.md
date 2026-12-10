# Contributing

Thanks for helping with Icon Studio. This guide covers how to set up,
how the code is organised, and what we expect from a change.

## Setup

From the project root, create an environment and install the development tools:

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
make install                     # installs the package with dev tools
make test
```

Python 3.10 or newer is required. The test suite runs offscreen, so it works
without a display. On Linux, the system may need the `libxcb` packages that Qt
uses, even offscreen.

## Daily commands

| Command | What it does |
|---|---|
| `make run` | Start the app. |
| `make test` | Run the test suite offscreen. |
| `make lint` | Run ruff and mypy. |
| `make format` | Apply ruff formatting and safe fixes. |
| `make build` | Build a PyInstaller bundle. |
| `make clean` | Remove build output and caches. |

## Where things go

The layer rules are in `docs/architecture.md`. In short:

- Pure data and rules belong in `model/`. Do not import Qt widgets there.
- Drawing and file writing belong in `core/`. Do not import `ui/`.
- Preset content belongs in `data/presets/` when possible, not in Python.
- Anything that touches disk, settings or the network belongs in `services/`
  or `library/`, and should take its location as a parameter so tests can
  redirect it.
- Widgets belong in `ui/widgets/`. Panels that edit the document belong in
  `ui/panels/`, and must edit it through `PanelBase.edit()`.

If a change needs to break one of these rules, raise it in the issue first.

## Making a change

1. Open an issue, or comment on an existing one, so the approach is agreed.
2. Create a branch from `main`.
3. Make the change in small commits, each with a clear message.
4. Add or update tests in the matching `tests/` folder.
5. Run `make lint` and `make test`. Both must pass.
6. Open a pull request that describes what changed and why.

### Adding a feature

Work through the layers in order, so each step can be tested before the next:

1. `model/`: the data, with validation in `validate.py` and encoding in
   `serialize.py`. Bump `FORMAT_VERSION` only if old files would be misread.
2. `core/`: the drawing or output, with a test in `tests/core/`.
3. `ui/`: the control, wired through a panel, with a test in `tests/ui/`.

### Adding a shape, overlay kind or setting

These touch several files, so check each one:

- **Shape:** `model/style.py` (the `Shape` enum), `core/geometry.py`
  (`shape_path`), `model/validate.py` (automatic through the enum), a preset
  if useful, and a test in `tests/core/test_geometry.py`.
- **Overlay kind:** `model/overlay.py` (the `OverlayKind` enum and
  `has_content`), `core/renderer.py` (`_draw_overlay`), `ui/panels/overlay_panel.py`,
  and a test in `tests/core/test_renderer.py`.
- **Setting:** one line in `SCHEMA` in `services/settings.py`. Add a control
  in `ui/dialogs/preferences.py` if users should change it.

### Adding a preset

Follow `docs/presets.md`. A preset-only change needs no Python, and only the
JSON file and a test run through `test_builtin_packs_all_load_cleanly`.

## Code style

- Formatting and import order come from ruff. Run `make format` before
  committing.
- Type hints on public functions. `mypy` checks `src/icon_studio`.
- Keep modules focused. A module that grows past a few hundred lines is a
  candidate for a split.
- Prefer dataclasses and enums to dictionaries inside the code. Dictionaries
  belong at the file boundary, in `serialize.py` and the preset loader.
- Use `get_logger()` from `logging_setup.py`. Log files live in the user's
  data folder, never in the repository.
- Comments explain why, not what. Docstrings say what a function promises.

## Tests

- Put tests next to the layer they cover, in the matching folder.
- Use the `tmp_path`, `tmp_settings` and `tmp_user_dirs` fixtures. A test
  should never write to a real user folder.
- Snapshot tests in `tests/core/test_renderer.py` compare against reference
  images. After an intentional visual change, regenerate them with
  `pytest --update-snapshots`, and review each new image before committing it.
- A bug fix comes with a test that fails before the fix and passes after.

## Documentation

- Update `docs/` in the same change as the code it describes.
- `docs/file_formats.md` changes whenever a saved field changes.
- Keep examples in the docs valid. The preset examples can be checked by
  loading them with `read_pack_file()`.

## Commit messages

Use the imperative mood and keep the subject under 72 characters:

    Add squircle shape to geometry

    The shape uses a superellipse with exponent 5 and is shared by the
    canvas and the menus. Tests cover bounds and centring.

## Reporting problems

When you open an issue, include the steps to reproduce, the Icon Studio
version (`icon-studio --version`), your operating system and Python version,
and the relevant lines from the log file. The log location is printed at
startup, and `--log-file PATH` sets it for one run.

## Licence

By contributing, you agree that your changes are released under the project's
MIT licence. Icons imported from Iconify keep their own licences, which are
recorded in the per-user asset library's `iconify/attribution.json`. Do not
add icons whose licence doesn't allow redistribution.
