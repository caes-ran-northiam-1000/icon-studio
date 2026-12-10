"""Overlay asset registry: finds, imports and previews SVG and raster files.

Three roots are searched:
    ASSET_ROOT           icons imported by the user or from Iconify (writable)
    ASSET_DIR            bundled assets shipped with the app (read-only)
    SYMBOL_DIR           the built-in SVG symbol library (read-only)

Overlays store paths relative to ASSET_ROOT where possible, so a project keeps
working when the user's folder moves. Bundled files are stored as absolute
paths, because they live inside the app.

Thumbnails are QImages, cached by file, modification time and size.
"""

from __future__ import annotations

import logging
import shutil
from collections import OrderedDict
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from PySide6.QtCore import QRectF
from PySide6.QtGui import QImage, QPainter

from ..config import ASSET_DIR, IMAGE_FILE_SUFFIXES, SYMBOL_DIR, USER_DATA_DIR
from ..core import svg_tools
from ..core.naming import unique_path
from ..core.paint import fit_rect
from ..model.export import safe_stem
from . import iconify

ASSET_ROOT: Final = USER_DATA_DIR / "assets"
USER_DIR: Final = ASSET_ROOT / "user"
MAX_IMPORT_BYTES: Final = 5 * 1024 * 1024
THUMB_TINT: Final = "#334155"
THUMB_CACHE_LIMIT: Final = 256
_SKIP_PREFIXES: Final = (".", "_")

_log = logging.getLogger("icon_studio.library.assets")
_thumb_cache: OrderedDict[tuple[str, int, int], QImage] = OrderedDict()


class AssetError(Exception):
    """An asset can't be imported or previewed. The message is for the user."""


def _label(path: Path) -> str:
    return path.stem.replace("-", " ").replace("_", " ").strip().title() or "Asset"


@dataclass(frozen=True)
class AssetInfo:
    path: Path
    source: str   # "user", "iconify" or "bundled"
    label: str

    @property
    def is_svg(self) -> bool:
        return self.path.suffix.lower() == ".svg"

    @property
    def stored_value(self) -> str:
        """Portable reference saved in an Overlay.file_path.

        User files are relative to the writable asset store. Shipped resources
        use stable virtual prefixes rather than PyInstaller's temporary bundle
        paths, so a project remains valid after the app restarts or is moved.
        """
        for root, prefix in ((SYMBOL_DIR, "@symbols"), (ASSET_DIR, "@bundled")):
            try:
                return f"{prefix}/{self.path.relative_to(root).as_posix()}"
            except ValueError:
                pass
        try:
            return self.path.relative_to(ASSET_ROOT).as_posix()
        except ValueError:
            # Compatibility for explicitly selected external files.
            return str(self.path)


class AssetRegistry:
    def __init__(self, roots: list[tuple[Path, str]] | None = None) -> None:
        self._roots: list[tuple[Path, str]] = roots or [
            (ASSET_ROOT, "user"),
            (ASSET_DIR, "bundled"),
            # Bundled vector symbols are selectable as ordinary file overlays.
            (SYMBOL_DIR, "bundled"),
        ]
        self._assets: list[AssetInfo] = []

    # ---------------------------------------------------------------- scanning --
    def scan(self) -> list[AssetInfo]:
        """Rebuild the list from disk. Call on startup and after imports from outside the app."""
        found: list[AssetInfo] = []
        seen: set[str] = set()

        for root, default_source in self._roots:
            if not root.is_dir():
                continue
            for path in sorted(root.rglob("*")):
                if not path.is_file() or path.suffix.lower() not in IMAGE_FILE_SUFFIXES:
                    continue
                parts = path.relative_to(root).parts
                if any(part.startswith(_SKIP_PREFIXES) for part in parts):
                    continue
                key = str(path.resolve())
                if key in seen:
                    continue
                seen.add(key)
                source = "iconify" if parts and parts[0] == "iconify" else default_source
                found.append(AssetInfo(path=path, source=source, label=_label(path)))

        self._assets = found
        return list(found)

    def assets(self, source: str | None = None) -> list[AssetInfo]:
        if not self._assets:
            self.scan()
        return [a for a in self._assets if source is None or a.source == source]

    def search(self, query: str) -> list[AssetInfo]:
        needle = query.strip().lower()
        return [
            a for a in self.assets()
            if not needle or needle in a.label.lower() or needle in a.path.name.lower()
        ]

    # --------------------------------------------------------------- resolving --
    def resolve(self, stored: str) -> Path | None:
        """Turn a stored overlay path into an existing file, or None."""
        return svg_tools.resolve_asset(stored, ASSET_ROOT)

    def find(self, path: Path | str) -> AssetInfo | None:
        target = Path(path).resolve()
        for asset in self.assets():
            if asset.path.resolve() == target:
                return asset
        return None

    # --------------------------------------------------------------- importing --
    def import_user_file(self, source: Path | str) -> AssetInfo:
        """Copy a file into the user folder. SVG files are sanitized on the way in."""
        src = Path(source).expanduser()
        suffix = src.suffix.lower()
        if suffix not in IMAGE_FILE_SUFFIXES:
            raise AssetError(f"{src.name}: unsupported file type {suffix or '(none)'}")
        if not src.is_file():
            raise AssetError(f"{src.name}: file not found")
        if src.stat().st_size > MAX_IMPORT_BYTES:
            raise AssetError(f"{src.name}: larger than {MAX_IMPORT_BYTES // (1024 * 1024)} MB")

        USER_DIR.mkdir(parents=True, exist_ok=True)
        target = unique_path(USER_DIR / f"{safe_stem(src.stem)}{suffix}")

        if suffix == ".svg":
            try:
                clean = iconify.sanitize_svg(src.read_text(encoding="utf-8", errors="replace"))
            except iconify.IconifyError as exc:
                raise AssetError(f"{src.name}: {exc}") from exc
            target.write_text(clean, encoding="utf-8")
        else:
            shutil.copyfile(src, target)

        info = AssetInfo(path=target, source="user", label=_label(target))
        self._assets.append(info)
        _log.info("Imported asset %s", target)
        return info

    def import_iconify(self, reference: str) -> AssetInfo:
        """Download an Iconify icon such as 'mdi:star' into the Iconify folder."""
        try:
            record = iconify.import_icon(iconify.IconRef.parse(reference))
        except iconify.IconifyError as exc:
            raise AssetError(str(exc)) from exc
        path = iconify.ICONIFY_DIR / record.path
        info = AssetInfo(path=path, source="iconify", label=_label(path))
        self._assets.append(info)
        return info

    # --------------------------------------------------------------- thumbnails --
    def thumbnail(self, asset: AssetInfo, size: int = 64) -> QImage | None:
        """A square, transparent preview of the asset, or None if it can't be drawn."""
        try:
            mtime = asset.path.stat().st_mtime_ns
        except OSError:
            return None

        key = (str(asset.path), mtime, size)
        cached = _thumb_cache.get(key)
        if cached is not None:
            _thumb_cache.move_to_end(key)
            return cached

        image = QImage(size, size, QImage.Format_ARGB32_Premultiplied)
        image.fill(0)
        painter = QPainter(image)
        painter.setRenderHint(QPainter.Antialiasing, True)
        painter.setRenderHint(QPainter.SmoothPixmapTransform, True)
        frame = QRectF(0, 0, size, size).adjusted(4, 4, -4, -4)

        drawn = False
        if asset.is_svg:
            renderer = svg_tools.svg_renderer(asset.path, tint=THUMB_TINT)
            if renderer is not None:
                ds = renderer.defaultSize()
                aspect = ds.width() / ds.height() if ds.height() else 1.0
                renderer.render(painter, fit_rect(frame, aspect))
                drawn = True
        else:
            raster = svg_tools.load_raster(asset.path)
            if raster is not None:
                aspect = raster.width() / raster.height() if raster.height() else 1.0
                painter.drawImage(fit_rect(frame, aspect), raster)
                drawn = True
        painter.end()

        if not drawn:
            return None

        _thumb_cache[key] = image
        while len(_thumb_cache) > THUMB_CACHE_LIMIT:
            _thumb_cache.popitem(last=False)
        return image
