"""Save and load documents as JSON.

Encoding is explicit, one function per type, so the file format is readable
and changes are deliberate. Loading validates the file first, then builds the
objects. Saving writes to a temporary file and replaces the target in one
step, so a crash mid-save can't corrupt an existing project.
"""

from __future__ import annotations

import contextlib
import json
import os
import tempfile
from dataclasses import fields
from enum import Enum
from pathlib import Path
from typing import Any

from ..config import DEFAULT_ACCENT, PROJECT_EXTENSION
from .document import IconDocument
from .layer import BaseShape, Effects, Layer, new_id
from .overlay import Overlay
from .style import Border, Fill, Gradient, GradientStop, Padding, Shadow, Shape, Transform
from .validate import FORMAT_ID, FORMAT_VERSION, Issue, has_errors, validate_document


class DocumentLoadError(Exception):
    """Raised when a project file can't be loaded. Carries every issue found."""

    def __init__(self, issues: list[Issue]) -> None:
        self.issues = issues
        errors = [str(i) for i in issues if i.level == "error"]
        super().__init__("; ".join(errors) or "invalid project file")


# ------------------------------------------------------------- flat objects --
def _flat_to_dict(obj: Any) -> dict[str, Any]:
    """Encode a dataclass whose fields are plain values or enums."""
    out: dict[str, Any] = {}
    for f in fields(obj):
        value = getattr(obj, f.name)
        out[f.name] = value.value if isinstance(value, Enum) else value
    return out


def _flat_from_dict(cls: type, data: dict[str, Any]) -> Any:
    """Decode a flat dataclass, using defaults for any missing key."""
    names = {f.name for f in fields(cls)}
    return cls(**{k: v for k, v in data.items() if k in names})


# ------------------------------------------------------------ nested values --
def _gradient_to_dict(g: Gradient) -> dict[str, Any]:
    return {
        "angle": g.angle,
        "stops": [{"position": s.position, "color": s.color} for s in g.stops],
    }


def _gradient_from_dict(data: dict[str, Any]) -> Gradient:
    stops = [GradientStop(float(s["position"]), s["color"]) for s in data["stops"]]
    return Gradient(stops=stops, angle=float(data.get("angle", 45.0)))


def _fill_to_dict(fill: Fill) -> dict[str, Any]:
    return {
        "color": fill.color,
        "gradient": _gradient_to_dict(fill.gradient) if fill.gradient else None,
    }


def _fill_from_dict(data: dict[str, Any]) -> Fill:
    gradient = data.get("gradient")
    return Fill(
        color=data.get("color", DEFAULT_ACCENT),
        gradient=_gradient_from_dict(gradient) if gradient else None,
    )


def _base_to_dict(base: BaseShape) -> dict[str, Any]:
    return {
        "shape": base.shape.value,
        "fill": _fill_to_dict(base.fill),
        "border": _flat_to_dict(base.border),
        "padding": _flat_to_dict(base.padding),
    }


def _base_from_dict(data: dict[str, Any]) -> BaseShape:
    return BaseShape(
        shape=data.get("shape", Shape.ROUNDED.value),
        fill=_fill_from_dict(data["fill"]) if "fill" in data else Fill(),
        border=_flat_from_dict(Border, data["border"]) if "border" in data else Border(),
        padding=_flat_from_dict(Padding, data["padding"]) if "padding" in data else Padding(),
    )


def _effects_to_dict(effects: Effects) -> dict[str, Any]:
    return {
        "shadow": _flat_to_dict(effects.shadow),
        "transform": _flat_to_dict(effects.transform),
    }


def _effects_from_dict(data: dict[str, Any]) -> Effects:
    return Effects(
        shadow=_flat_from_dict(Shadow, data["shadow"]) if "shadow" in data else Shadow(),
        transform=(
            _flat_from_dict(Transform, data["transform"]) if "transform" in data else Transform()
        ),
    )


# ------------------------------------------------------------------ layers --
def layer_to_dict(layer: Layer) -> dict[str, Any]:
    return {
        "id": layer.id,
        "name": layer.name,
        "visible": layer.visible,
        "locked": layer.locked,
        "opacity": layer.opacity,
        "base": _base_to_dict(layer.base),
        "overlay": _flat_to_dict(layer.overlay),
        "effects": _effects_to_dict(layer.effects),
    }


def layer_from_dict(data: dict[str, Any]) -> Layer:
    return Layer(
        name=data.get("name", "Layer"),
        base=_base_from_dict(data["base"]) if "base" in data else BaseShape(),
        overlay=_flat_from_dict(Overlay, data["overlay"]) if "overlay" in data else Overlay(),
        effects=_effects_from_dict(data["effects"]) if "effects" in data else Effects(),
        visible=data.get("visible", True),
        locked=data.get("locked", False),
        opacity=data.get("opacity", 1.0),
        id=data.get("id") or new_id(),
    )


# --------------------------------------------------------------- documents --
def document_to_dict(doc: IconDocument) -> dict[str, Any]:
    """Encode a whole document as plain JSON-compatible data."""
    return {
        "format": FORMAT_ID,
        "version": FORMAT_VERSION,
        "document": {
            "name": doc.name,
            "author": doc.author,
            "created_at": doc.created_at,
            "modified_at": doc.modified_at,
            "canvas_size": doc.canvas_size,
            "background": _fill_to_dict(doc.background) if doc.background else None,
        },
        "selected": doc.selected,
        "layers": [layer_to_dict(layer) for layer in doc.layers],
    }


def _decode(data: Any, base_dir: Path | None) -> tuple[IconDocument, list[Issue]]:
    issues = validate_document(data, base_dir)
    if has_errors(issues):
        raise DocumentLoadError(issues)

    meta = data.get("document", {})
    background_data = meta.get("background")
    layers = [layer_from_dict(item) for item in data.get("layers", [])]

    doc = IconDocument(
        name=meta.get("name", "Untitled icon"),
        canvas_size=meta.get("canvas_size", 512),
        background=_fill_from_dict(background_data) if background_data else None,
        layers=layers,
    )
    doc.author = meta.get("author", "")
    doc.created_at = meta.get("created_at", doc.created_at)
    doc.modified_at = meta.get("modified_at", doc.modified_at)
    doc.select(data.get("selected"))
    doc.mark_clean()
    return doc, issues


def document_from_dict(data: Any, base_dir: Path | str | None = None) -> IconDocument:
    """Build a document from decoded data. Raises DocumentLoadError on errors."""
    doc, _ = _decode(data, Path(base_dir) if base_dir is not None else None)
    return doc


def load_document(
    path: Path | str, base_dir: Path | str | None = None
) -> tuple[IconDocument, list[Issue]]:
    """Load a project file. Returns the document and any warnings.

    base_dir defaults to the file's own folder, for resolving relative image paths.
    """
    source = Path(path)
    try:
        raw = json.loads(source.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise DocumentLoadError([Issue("$", f"not valid JSON: {exc}")]) from exc
    folder = Path(base_dir) if base_dir is not None else source.parent
    return _decode(raw, folder)


def save_document(doc: IconDocument, path: Path | str) -> Path:
    """Write the document atomically and mark it clean. Returns the saved path."""
    target = Path(path)
    if target.suffix != PROJECT_EXTENSION:
        target = target.with_suffix(PROJECT_EXTENSION)
    target.parent.mkdir(parents=True, exist_ok=True)

    payload = json.dumps(document_to_dict(doc), indent=2, ensure_ascii=False) + "\n"

    fd, tmp_name = tempfile.mkstemp(dir=target.parent, prefix=".tmp-", suffix=".part")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, target)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp_name)
        raise

    doc.mark_clean()
    return target
