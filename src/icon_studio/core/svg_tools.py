"""SVG and raster asset loading, recoloring, and caching.

Icon sets like Iconify draw monochrome icons with fill="currentColor". Replacing
that keyword with the overlay color lets one file take any tint. Full-colour
SVGs have no currentColor and pass through unchanged.

Loaded renderers and images are cached by (path, modification time, tint), so
editing a file on disk shows up on the next render.
"""

from __future__ import annotations

import logging
import re
from collections import OrderedDict
from pathlib import Path
from typing import Final

from PySide6.QtCore import QByteArray
from PySide6.QtGui import QImage
from PySide6.QtSvg import QSvgRenderer

from ..config import ASSET_DIR, IMAGE_FILE_SUFFIXES, SYMBOL_DIR

_log = logging.getLogger("icon_studio.core.svg_tools")

CACHE_LIMIT: Final = 64
_CURRENT_COLOR_RE: Final = re.compile(r"currentcolor", re.IGNORECASE)

_svg_cache: OrderedDict[tuple[str, int, str | None], QSvgRenderer] = OrderedDict()
_raster_cache: OrderedDict[tuple[str, int], QImage] = OrderedDict()


def is_svg(path: Path) -> bool:
    return path.suffix.lower() == ".svg"


def is_supported_image(path: Path) -> bool:
    return path.suffix.lower() in IMAGE_FILE_SUFFIXES


def resolve_asset(file_path: str, asset_dir: Path | None) -> Path | None:
    """Resolve a saved asset reference to a real file.

    ``@symbols/`` and ``@bundled/`` are stable references into the read-only
    application resources. Ordinary relative paths resolve inside the user's
    asset directory. Absolute paths remain supported for older projects.
    """
    if not file_path:
        return None

    roots = (("@symbols/", SYMBOL_DIR), ("@bundled/", ASSET_DIR))
    for prefix, root in roots:
        if file_path.startswith(prefix):
            relative = Path(file_path[len(prefix):])
            if relative.is_absolute() or ".." in relative.parts:
                return None
            candidate = (root / relative).resolve()
            try:
                candidate.relative_to(root.resolve())
            except ValueError:
                return None
            return candidate if candidate.is_file() else None

    candidate = Path(file_path).expanduser()
    if not candidate.is_absolute() and asset_dir is not None:
        root = asset_dir.expanduser().resolve()
        candidate = (root / candidate).resolve()
        try:
            candidate.relative_to(root)
        except ValueError:
            return None
    return candidate if candidate.is_file() else None


def recolor_svg_text(text: str, color_hex6: str) -> str:
    """Replace every currentColor keyword with the given #RRGGBB color."""
    return _CURRENT_COLOR_RE.sub(color_hex6, text)


def _bounded_put(cache: OrderedDict, key, value) -> None:
    cache[key] = value
    cache.move_to_end(key)
    while len(cache) > CACHE_LIMIT:
        cache.popitem(last=False)


def svg_renderer(path: Path, tint: str | None = None) -> QSvgRenderer | None:
    """Return a renderer for an SVG file, tinted if tint is given. None on failure."""
    try:
        mtime = path.stat().st_mtime_ns
    except OSError:
        return None

    tint6 = tint.lstrip("#")[:6].upper() if tint else None
    key = (str(path), mtime, tint6)
    cached = _svg_cache.get(key)
    if cached is not None:
        _svg_cache.move_to_end(key)
        return cached

    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        _log.warning("Could not read SVG %s: %s", path, exc)
        return None

    if tint6:
        text = recolor_svg_text(text, "#" + tint6)

    renderer = QSvgRenderer(QByteArray(text.encode("utf-8")))
    if not renderer.isValid():
        _log.warning("Invalid SVG, skipped: %s", path)
        return None

    _bounded_put(_svg_cache, key, renderer)
    return renderer


def load_raster(path: Path) -> QImage | None:
    """Load a PNG, JPG, BMP or ICO file. None if it cannot be read."""
    try:
        mtime = path.stat().st_mtime_ns
    except OSError:
        return None

    key = (str(path), mtime)
    cached = _raster_cache.get(key)
    if cached is not None:
        _raster_cache.move_to_end(key)
        return cached

    image = QImage(str(path))
    if image.isNull():
        _log.warning("Could not decode image, skipped: %s", path)
        return None

    _bounded_put(_raster_cache, key, image)
    return image


def clear_cache() -> None:
    _svg_cache.clear()
    _raster_cache.clear()
