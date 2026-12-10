"""Schema checks for project files loaded from disk.

validate_document() never raises. It returns a list of Issue objects. Errors
stop the file from loading. Warnings, such as a missing image file, let the
file load and are shown to the user.

The format version lives here so serialize.py and this module agree on it.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from ..config import (
    ASSET_DIR,
    IMAGE_FILE_SUFFIXES,
    MAX_CANVAS_SIZE,
    MIN_CANVAS_SIZE,
    SYMBOL_DIR,
    USER_DATA_DIR,
)
from .document import MAX_LAYERS
from .overlay import MAX_TEXT_LENGTH, OverlayKind, Symbol
from .style import BORDER_MAX, PADDING_MAX, Shape, is_valid_color

FORMAT_ID: Final = "icon-studio"
FORMAT_VERSION: Final = 1

_KNOWN_TOP_LEVEL: Final = frozenset({"format", "version", "document", "selected", "layers"})
USER_ASSET_DIR: Final = USER_DATA_DIR / "assets"


@dataclass(frozen=True)
class Issue:
    path: str       # location in the file, for example "$.layers[2].base.fill"
    message: str
    level: str = "error"   # "error" or "warning"

    def __str__(self) -> str:
        return f"{self.level}: {self.path}: {self.message}"


def has_errors(issues: list[Issue]) -> bool:
    return any(issue.level == "error" for issue in issues)


class _Report:
    def __init__(self) -> None:
        self.items: list[Issue] = []

    def error(self, path: str, message: str) -> None:
        self.items.append(Issue(path, message, "error"))

    def warn(self, path: str, message: str) -> None:
        self.items.append(Issue(path, message, "warning"))


# ------------------------------------------------------------ field helpers --
def _section(r: _Report, data: dict[str, Any], key: str, path: str) -> dict[str, Any] | None:
    if key not in data:
        return None
    value = data[key]
    if not isinstance(value, dict):
        r.error(f"{path}.{key}", "must be an object")
        return None
    return value


def _number(
    r: _Report, data: dict[str, Any], key: str, path: str, low: float, high: float
) -> None:
    if key not in data:
        return
    value = data[key]
    full = f"{path}.{key}"
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        r.error(full, "must be a number")
    elif not low <= value <= high:
        r.error(full, f"must be between {low} and {high}")


def _text(r: _Report, data: dict[str, Any], key: str, path: str, max_len: int) -> None:
    if key not in data:
        return
    value = data[key]
    full = f"{path}.{key}"
    if not isinstance(value, str):
        r.error(full, "must be text")
    elif len(value) > max_len:
        r.error(full, f"must be at most {max_len} characters")


def _flag(r: _Report, data: dict[str, Any], key: str, path: str) -> None:
    if key in data and not isinstance(data[key], bool):
        r.error(f"{path}.{key}", "must be true or false")


def _color(r: _Report, data: dict[str, Any], key: str, path: str) -> None:
    if key in data and not is_valid_color(data[key]):
        r.error(f"{path}.{key}", f"not a hex color: {data[key]!r}")


def _enum(r: _Report, data: dict[str, Any], key: str, path: str, enum_cls: type) -> None:
    if key not in data:
        return
    try:
        enum_cls(data[key])
    except ValueError:
        choices = ", ".join(member.value for member in enum_cls)
        r.error(f"{path}.{key}", f"must be one of: {choices}")


# ----------------------------------------------------------- object checks --
def _check_gradient(r: _Report, data: dict[str, Any], path: str) -> None:
    _number(r, data, "angle", path, -360, 360)
    stops = data.get("stops")
    if not isinstance(stops, list):
        r.error(f"{path}.stops", "must be a list")
        return
    if len(stops) < 2:
        r.error(f"{path}.stops", "needs at least two stops")
    for i, stop in enumerate(stops):
        sp = f"{path}.stops[{i}]"
        if not isinstance(stop, dict):
            r.error(sp, "must be an object")
            continue
        _number(r, stop, "position", sp, 0.0, 1.0)
        if "color" not in stop:
            r.error(f"{sp}.color", "is required")
        else:
            _color(r, stop, "color", sp)


def _check_fill(r: _Report, data: dict[str, Any], path: str) -> None:
    _color(r, data, "color", path)
    # `null` is accepted as the legacy spelling of a solid fill. New files
    # omit the key entirely, keeping the project schema compact and canonical.
    if data.get("gradient") is None:
        return
    gradient = _section(r, data, "gradient", path)
    if gradient is not None:
        _check_gradient(r, gradient, f"{path}.gradient")


def _check_border(r: _Report, data: dict[str, Any], path: str) -> None:
    _number(r, data, "width", path, 0.0, BORDER_MAX)
    _color(r, data, "color", path)


def _check_padding(r: _Report, data: dict[str, Any], path: str) -> None:
    _number(r, data, "amount", path, 0.0, PADDING_MAX)


def _safe_resource_path(root: Path, relative: Path) -> Path | None:
    """Resolve a bundled resource path without allowing ``..`` traversal."""
    if relative.is_absolute() or ".." in relative.parts:
        return None
    root = root.resolve()
    candidate = (root / relative).resolve()
    try:
        candidate.relative_to(root)
    except ValueError:
        return None
    return candidate


def _file_reference_exists(file_path: str, base_dir: Path | None) -> bool:
    """Check the paths understood by the renderer, plus project-relative legacy paths."""
    if file_path.startswith("@symbols/"):
        candidate = _safe_resource_path(SYMBOL_DIR, Path(file_path[len("@symbols/"):]))
        return candidate is not None and candidate.is_file()
    if file_path.startswith("@bundled/"):
        candidate = _safe_resource_path(ASSET_DIR, Path(file_path[len("@bundled/"):]))
        return candidate is not None and candidate.is_file()

    candidate = Path(file_path).expanduser()
    if candidate.is_absolute():
        return candidate.is_file()

    # The primary location is the application's asset library. Older project
    # files may instead store paths relative to their own folder, so check that
    # location too for backwards compatibility.
    roots = [USER_ASSET_DIR]
    if base_dir is not None:
        roots.append(Path(base_dir))
    for root in roots:
        resolved = _safe_resource_path(root, candidate)
        if resolved is not None and resolved.is_file():
            return True
    return False


def _check_file_reference(
    r: _Report, file_path: str, path: str, base_dir: Path | None
) -> None:
    if not file_path:
        return
    suffix = Path(file_path).suffix.lower()
    if suffix not in IMAGE_FILE_SUFFIXES:
        r.warn(path, f"unsupported image type {suffix or '(none)'}")
    if not _file_reference_exists(file_path, base_dir):
        r.warn(path, f"image file not found: {file_path}")


def _check_overlay(r: _Report, data: dict[str, Any], path: str, base_dir: Path | None) -> None:
    _enum(r, data, "kind", path, OverlayKind)
    _enum(r, data, "symbol", path, Symbol)
    _text(r, data, "text", path, MAX_TEXT_LENGTH)
    _text(r, data, "glyph", path, 2)
    _text(r, data, "font_family", path, 80)
    _text(r, data, "file_path", path, 1024)
    _color(r, data, "color", path)
    _flag(r, data, "bold", path)
    _number(r, data, "scale", path, 0.05, 1.0)
    _number(r, data, "offset_x", path, -0.5, 0.5)
    _number(r, data, "offset_y", path, -0.5, 0.5)
    _number(r, data, "opacity", path, 0.0, 1.0)
    if data.get("kind") == OverlayKind.FILE.value:
        _check_file_reference(r, str(data.get("file_path", "")), f"{path}.file_path", base_dir)


def _check_effects(r: _Report, data: dict[str, Any], path: str) -> None:
    shadow = _section(r, data, "shadow", path)
    if shadow is not None:
        sp = f"{path}.shadow"
        _flag(r, shadow, "enabled", sp)
        _number(r, shadow, "offset_x", sp, -0.5, 0.5)
        _number(r, shadow, "offset_y", sp, -0.5, 0.5)
        _number(r, shadow, "blur", sp, 0.0, 0.5)
        _color(r, shadow, "color", sp)
        _number(r, shadow, "opacity", sp, 0.0, 1.0)

    transform = _section(r, data, "transform", path)
    if transform is not None:
        tp = f"{path}.transform"
        _number(r, transform, "rotation", tp, -360, 360)
        _number(r, transform, "scale", tp, 0.1, 2.0)
        _number(r, transform, "offset_x", tp, -0.5, 0.5)
        _number(r, transform, "offset_y", tp, -0.5, 0.5)


def _check_layer(r: _Report, layer: Any, path: str, base_dir: Path | None) -> None:
    if not isinstance(layer, dict):
        r.error(path, "must be an object")
        return

    _text(r, layer, "name", path, 120)
    _text(r, layer, "id", path, 64)
    _flag(r, layer, "visible", path)
    _flag(r, layer, "locked", path)
    _number(r, layer, "opacity", path, 0.0, 1.0)

    base = _section(r, layer, "base", path)
    shape_value = "rounded"
    if base is not None:
        bp = f"{path}.base"
        _enum(r, base, "shape", bp, Shape)
        shape_value = base.get("shape", "rounded")
        fill = _section(r, base, "fill", bp)
        if fill is not None:
            _check_fill(r, fill, f"{bp}.fill")
        border = _section(r, base, "border", bp)
        if border is not None:
            _check_border(r, border, f"{bp}.border")
        padding = _section(r, base, "padding", bp)
        if padding is not None:
            _check_padding(r, padding, f"{bp}.padding")

    overlay_kind = "none"
    overlay = _section(r, layer, "overlay", path)
    if overlay is not None:
        _check_overlay(r, overlay, f"{path}.overlay", base_dir)
        overlay_kind = overlay.get("kind", "none")

    effects = _section(r, layer, "effects", path)
    if effects is not None:
        _check_effects(r, effects, f"{path}.effects")

    if shape_value == Shape.NONE.value and overlay_kind == OverlayKind.NONE.value:
        r.warn(path, "layer has no shape and no overlay, so it draws nothing")


# --------------------------------------------------------------- document --
def validate_document(data: Any, base_dir: Path | str | None = None) -> list[Issue]:
    """Check a decoded project file. Returns all issues found, never raises.

    base_dir is used to resolve relative image paths. Pass the project's folder.
    """
    r = _Report()
    base = Path(base_dir) if base_dir is not None else None

    if not isinstance(data, dict):
        r.error("$", "project file must contain a JSON object")
        return r.items

    if data.get("format") != FORMAT_ID:
        r.error("$.format", f"expected {FORMAT_ID!r}")

    version = data.get("version")
    if isinstance(version, bool) or not isinstance(version, int):
        r.error("$.version", "must be a whole number")
    elif version < 1:
        r.error("$.version", "must be 1 or higher")
    elif version > FORMAT_VERSION:
        r.error("$.version", "saved by a newer version of Icon Studio")

    for key in data:
        if key not in _KNOWN_TOP_LEVEL:
            r.warn(f"$.{key}", "unknown field, it will be ignored")

    doc = _section(r, data, "document", "$")
    if doc is not None:
        _text(r, doc, "name", "$.document", 120)
        _text(r, doc, "author", "$.document", 200)
        _text(r, doc, "created_at", "$.document", 40)
        _text(r, doc, "modified_at", "$.document", 40)
        _number(r, doc, "canvas_size", "$.document", MIN_CANVAS_SIZE, MAX_CANVAS_SIZE)
        # A missing or explicit null background both mean a transparent canvas.
        # Only validate it as a fill when a fill object is actually supplied.
        if doc.get("background") is not None:
            background = _section(r, doc, "background", "$.document")
            if background is not None:
                _check_fill(r, background, "$.document.background")

    layers: Any = data.get("layers", [])
    layer_count = 0
    if not isinstance(layers, list):
        r.error("$.layers", "must be a list")
    else:
        layer_count = len(layers)
        if layer_count > MAX_LAYERS:
            r.error("$.layers", f"a document can hold at most {MAX_LAYERS} layers")
        seen_ids: set[str] = set()
        for i, layer in enumerate(layers):
            lp = f"$.layers[{i}]"
            _check_layer(r, layer, lp, base)
            if isinstance(layer, dict) and isinstance(layer.get("id"), str):
                if layer["id"] in seen_ids:
                    r.warn(lp, "duplicate layer id, a new one will be assigned")
                seen_ids.add(layer["id"])

    if "selected" in data and data["selected"] is not None:
        selected = data["selected"]
        if isinstance(selected, bool) or not isinstance(selected, int):
            r.error("$.selected", "must be a whole number or null")
        elif not 0 <= selected < layer_count:
            r.error("$.selected", "does not match any layer")

    return r.items
