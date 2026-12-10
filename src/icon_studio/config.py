"""Paths, constants and defaults shared across Icon Studio.

Anything other modules need to know about the environment lives here, so
packaged builds and tests can change behaviour in one place.

Set the ICON_STUDIO_HOME environment variable to move user data elsewhere.
"""

from __future__ import annotations

import logging
import os
import sys
import sysconfig
from pathlib import Path
from typing import Final

# ---------------------------------------------------------------- identity --
APP_NAME: Final = "Icon Studio"
APP_SLUG: Final = "icon-studio"
ORG_NAME: Final = "IconStudio"
ORG_DOMAIN: Final = "org.iconstudio"

# ------------------------------------------------------------------- paths --
IS_FROZEN: Final = bool(getattr(sys, "frozen", False))

PACKAGE_DIR: Final = Path(__file__).resolve().parent
# src/icon_studio/config.py -> project root is two levels above src/
PROJECT_ROOT: Final = Path(__file__).resolve().parents[2]


def _bundle_root() -> Path:
    """Locate read-only resources in source, wheel, or frozen installations."""
    if IS_FROZEN:
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))

    # Editable/source installs keep data beside pyproject.toml. Wheels install
    # the same tree into sys.prefix/data via setuptools data-files.
    source_has_data = (PROJECT_ROOT / "data" / "presets").is_dir()
    if source_has_data:
        return PROJECT_ROOT

    # sysconfig's data scheme also handles ``pip install --user`` where the
    # resource prefix is not necessarily sys.prefix.
    for installed_root in (Path(sysconfig.get_path("data")), Path(sys.prefix)):
        if (installed_root / "data" / "presets").is_dir():
            return installed_root
    return PROJECT_ROOT


BUNDLE_ROOT: Final = _bundle_root()
DATA_DIR: Final = BUNDLE_ROOT / "data"
PRESET_DIR: Final = DATA_DIR / "presets"
GLYPH_FILE: Final = DATA_DIR / "glyphs" / "glyphs.json"
SYMBOL_DIR: Final = DATA_DIR / "symbols"
FONT_DIR: Final = DATA_DIR / "fonts"
APP_ICON_PATH: Final = DATA_DIR / "icons" / "app_icon.png"
ASSET_DIR: Final = BUNDLE_ROOT / "assets"


def _user_data_dir() -> Path:
    """Per-user writable folder for projects, user presets, logs and autosaves."""
    override = os.environ.get("ICON_STUDIO_HOME")
    if override:
        return Path(override).expanduser()

    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / APP_NAME
    if sys.platform.startswith("win"):
        appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        return Path(appdata) / APP_NAME

    xdg = os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    return Path(xdg) / APP_SLUG


USER_DATA_DIR: Final = _user_data_dir()
USER_PRESET_DIR: Final = USER_DATA_DIR / "presets"
PROJECTS_DIR: Final = USER_DATA_DIR / "projects"
AUTOSAVE_DIR: Final = USER_DATA_DIR / "autosave"


def _log_dir() -> Path:
    if sys.platform == "darwin" and not os.environ.get("ICON_STUDIO_HOME"):
        return Path.home() / "Library" / "Logs" / APP_NAME
    return USER_DATA_DIR / "logs"


LOG_DIR: Final = _log_dir()
LOG_FILE: Final = LOG_DIR / "icon_studio.log"
LOG_MAX_BYTES: Final = 1_000_000
LOG_BACKUP_COUNT: Final = 3


def default_export_dir() -> Path:
    """Desktop if it exists, otherwise the home folder."""
    desktop = Path.home() / "Desktop"
    return desktop if desktop.is_dir() else Path.home()


# --------------------------------------------------------------- canvas ----
DEFAULT_CANVAS_SIZE: Final = 512
MIN_CANVAS_SIZE: Final = 16
MAX_CANVAS_SIZE: Final = 2048

DEFAULT_PADDING: Final = 0.08      # fraction of the icon size
DEFAULT_ACCENT: Final = "#5B8DEF"
DEFAULT_TEXT_COLOR: Final = "#FFFFFF"

# --------------------------------------------------------------- export ----
EXPORT_FORMATS: Final = ("png", "svg", "ico", "icns")
PNG_EXPORT_SIZES: Final = (16, 32, 48, 64, 128, 256, 512, 1024)
ICO_SIZES: Final = (16, 24, 32, 48, 64, 128, 256)
ICNS_SIZES: Final = (16, 32, 64, 128, 256, 512, 1024)
PROJECT_EXTENSION: Final = ".icstudio"

# ----------------------------------------------------------------- files ---
IMAGE_FILE_FILTER: Final = "Icons (*.svg *.png *.ico *.jpg *.jpeg *.bmp)"
IMAGE_FILE_SUFFIXES: Final = frozenset({".svg", ".png", ".ico", ".jpg", ".jpeg", ".bmp"})

# ------------------------------------------------------------- behaviour ---
UNDO_LIMIT: Final = 200
MAX_RECENT_ITEMS: Final = 10
AUTOSAVE_INTERVAL_MS: Final = 2 * 60 * 1000

_log = logging.getLogger("icon_studio.config")


def ensure_directories() -> None:
    """Create the user folders. Failures are logged, not raised."""
    for folder in (USER_DATA_DIR, USER_PRESET_DIR, PROJECTS_DIR, AUTOSAVE_DIR, LOG_DIR):
        try:
            folder.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            _log.warning("Could not create %s: %s", folder, exc)
