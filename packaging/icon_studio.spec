# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for Icon Studio.

Run through scripts/package.py, or directly:
    python -m PyInstaller packaging/icon_studio.spec --noconfirm

Bundled read-only data (presets, glyphs, symbols, fonts, icons, assets) is
placed where config.BUNDLE_ROOT expects it when sys.frozen is set. Writable
data (projects, user presets, logs) lives in the user's folder, never here.
"""

import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_submodules

_spec_location = Path(SPECPATH).resolve()
ROOT = next(
    (candidate for candidate in (_spec_location, *_spec_location.parents)
     if (candidate / "pyproject.toml").is_file()),
    _spec_location.parent,
)
SRC = ROOT / "src"
IS_MAC = sys.platform == "darwin"
IS_WIN = sys.platform.startswith("win")

APP_NAME = "Icon Studio"
EXE_NAME = "Icon Studio" if IS_WIN else "icon-studio"
BUNDLE_ID = "org.iconstudio.app"
VERSION = "1.0.0"

# Read-only data the app loads at runtime. Each entry is (source, dest folder
# inside the bundle). config.BUNDLE_ROOT points at the bundle root, so
# "data/presets" in the bundle matches config.PRESET_DIR.
datas = [
    (str(ROOT / "data" / "presets"), "data/presets"),
    (str(ROOT / "data" / "glyphs"), "data/glyphs"),
    (str(ROOT / "data" / "symbols"), "data/symbols"),
    (str(ROOT / "data" / "fonts"), "data/fonts"),
    (str(ROOT / "data" / "icons"), "data/icons"),
    (str(ROOT / "assets"), "assets"),
    (str(ROOT / "LICENSE"), "."),
]

# Only include files that exist, so a missing optional folder doesn't break the build.
datas = [(src, dst) for src, dst in datas if Path(src).exists()]

hiddenimports = collect_submodules("icon_studio")

a = Analysis(
    [str(SRC / "icon_studio" / "__main__.py")],
    pathex=[str(SRC)],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        "tkinter",
        "unittest",
        "pydoc",
        "test",
        "pytest",
        "mypy",
        "ruff",
        "PyInstaller",
    ],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name=EXE_NAME,
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,            # keep the console so --version and --debug print
    disable_windowed_traceback=False,
    argv_emulation=IS_MAC,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name=EXE_NAME,
)

if IS_MAC:
    app = BUNDLE(
        coll,
        name=f"{APP_NAME}.app",
        icon=str(ROOT / "data" / "icons" / "app_icon.icns")
        if (ROOT / "data" / "icons" / "app_icon.icns").exists() else None,
        bundle_identifier=BUNDLE_ID,
        info_plist=str(ROOT / "packaging" / "macos" / "Info.plist"),
        version=VERSION,
    )
