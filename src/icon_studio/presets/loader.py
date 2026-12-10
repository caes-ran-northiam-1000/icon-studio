"""Preset model, builder helpers, and JSON pack reading.

A preset stores its layers as plain dictionaries in the same shape that
model/serialize.py writes. One format therefore serves three sources:
built-in Python packs, JSON packs in data/presets, and user presets saved
from a document.

Every preset is checked with model/validate.py before it is accepted, so a
broken file is reported as an issue instead of crashing the app.

The helper functions at the bottom (solid, gradient, layer, text, glyph,
symbol, image, drop_shadow) keep built-in packs short. They produce the same
dictionaries that the JSON files contain.
"""

from __future__ import annotations

import copy
import json
import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from ..config import DEFAULT_CANVAS_SIZE, MAX_CANVAS_SIZE, MIN_CANVAS_SIZE
from ..model.document import IconDocument
from ..model.serialize import document_from_dict
from ..model.validate import FORMAT_ID, FORMAT_VERSION, Issue, has_errors, validate_document

PACK_FORMAT: Final = "icon-studio-presets"
PACK_VERSION: Final = 1
MAX_PRESETS_PER_PACK: Final = 500
MAX_NAME_LENGTH: Final = 80

LayerDict = dict[str, Any]

_log = logging.getLogger("icon_studio.presets")
_SLUG_RE = re.compile(r"[^a-z0-9]+")


class PresetError(Exception):
    """A preset or pack can't be used. The message says why."""


def slugify(text: str) -> str:
    """Lower-case, ASCII-only identifier: 'Soft Gradient' -> 'soft-gradient'."""
    slug = _SLUG_RE.sub("-", text.lower()).strip("-")
    return slug or "preset"


# ------------------------------------------------------------------ model --
@dataclass(frozen=True)
class Preset:
    """One ready-made icon: a list of layer dictionaries plus metadata.

    id is "<pack>/<slug>", so it's unique across packs. source says where the
    preset came from: "builtin", "json" or "user".
    """

    id: str
    name: str
    category: str
    pack: str
    layers: tuple[LayerDict, ...]
    description: str = ""
    tags: tuple[str, ...] = ()
    canvas_size: int | None = None
    background: dict[str, Any] | None = None
    source: str = "builtin"

    @property
    def layer_count(self) -> int:
        return len(self.layers)

    def project_dict(self, name: str | None = None) -> dict[str, Any]:
        """A full project file dictionary, ready for document_from_dict()."""
        return {
            "format": FORMAT_ID,
            "version": FORMAT_VERSION,
            "document": {
                "name": name or self.name,
                "canvas_size": self.canvas_size or DEFAULT_CANVAS_SIZE,
                "background": copy.deepcopy(self.background),
            },
            "selected": len(self.layers) - 1 if self.layers else None,
            "layers": copy.deepcopy(list(self.layers)),
        }

    def to_document(self, name: str | None = None) -> IconDocument:
        """Build a new, independent IconDocument from this preset."""
        return document_from_dict(self.project_dict(name))

    def to_dict(self) -> dict[str, Any]:
        """The entry written into a pack file. Round-trips through preset_from_dict."""
        data: dict[str, Any] = {
            "name": self.name,
            "description": self.description,
            "tags": list(self.tags),
            "layers": copy.deepcopy(list(self.layers)),
        }
        if self.canvas_size is not None:
            data["canvas_size"] = self.canvas_size
        if self.background is not None:
            data["background"] = copy.deepcopy(self.background)
        return data


@dataclass(frozen=True)
class PresetPack:
    """A named group of presets. Its title is the category shown in the UI."""

    id: str
    title: str
    presets: tuple[Preset, ...]
    source: str = "builtin"

    def to_dict(self) -> dict[str, Any]:
        """The full JSON document for this pack, as written to data/presets/."""
        return {
            "format": PACK_FORMAT,
            "version": PACK_VERSION,
            "pack": self.id,
            "title": self.title,
            "presets": [preset.to_dict() for preset in self.presets],
        }


def make_preset(
    name: str,
    *,
    pack: str,
    category: str,
    layers: list[LayerDict] | tuple[LayerDict, ...],
    description: str = "",
    tags: tuple[str, ...] | list[str] = (),
    canvas_size: int | None = None,
    background: dict[str, Any] | None = None,
    source: str = "builtin",
) -> Preset:
    """Create a Preset in code. The id is derived from the pack and name."""
    return Preset(
        id=f"{pack}/{slugify(name)}",
        name=name,
        category=category,
        pack=pack,
        layers=tuple(copy.deepcopy(list(layers))),
        description=description,
        tags=tuple(t.lower() for t in tags),
        canvas_size=canvas_size,
        background=background,
        source=source,
    )


# ------------------------------------------------------------ validation --
def _validate_body(
    layers: list[Any],
    name: str,
    canvas_size: object,
    background: object,
) -> list[Issue]:
    document: dict[str, Any] = {"name": name}
    if canvas_size is not None:
        document["canvas_size"] = canvas_size
    if background is not None:
        document["background"] = background
    project = {
        "format": FORMAT_ID,
        "version": FORMAT_VERSION,
        "document": document,
        "layers": list(layers),
    }
    return validate_document(project)


def preset_from_dict(
    data: Any,
    *,
    pack_id: str,
    category: str,
    tag: str = "json",
    origin: str = "preset",
) -> Preset:
    """Build a Preset from decoded JSON. Raises PresetError with a readable reason."""
    if not isinstance(data, dict):
        raise PresetError(f"{origin}: must be an object")

    name = str(data.get("name") or "").strip()[:MAX_NAME_LENGTH]
    if not name:
        raise PresetError(f"{origin}: name is required")
    label = f"{origin} '{name}'"

    raw_layers = data.get("layers")
    if not isinstance(raw_layers, list) or not raw_layers:
        raise PresetError(f"{label}: needs at least one layer")

    issues = _validate_body(
        raw_layers, name, data.get("canvas_size"), data.get("background")
    )
    if has_errors(issues):
        details = "; ".join(str(i) for i in issues if i.level == "error")
        raise PresetError(f"{label}: {details}")

    tags = data.get("tags", [])
    if not isinstance(tags, list) or not all(isinstance(t, str) for t in tags):
        raise PresetError(f"{label}: tags must be a list of text")

    return Preset(
        id=f"{pack_id}/{slugify(name)}",
        name=name,
        category=category,
        pack=pack_id,
        layers=tuple(copy.deepcopy(raw_layers)),
        description=str(data.get("description") or "").strip(),
        tags=tuple(t.strip().lower() for t in tags if t.strip()),
        canvas_size=data.get("canvas_size"),
        background=copy.deepcopy(data.get("background")),
        source=tag,
    )


def pack_from_dict(
    raw: Any,
    *,
    tag: str = "json",
    origin: str = "pack",
) -> tuple[PresetPack, list[Issue]]:
    """Build a pack from decoded JSON.

    A broken pack header raises PresetError. A broken individual preset is
    skipped and reported in the returned issue list, so the rest still loads.
    """
    if not isinstance(raw, dict):
        raise PresetError(f"{origin}: a preset pack must be a JSON object")
    if raw.get("format") != PACK_FORMAT:
        raise PresetError(f"{origin}: not an Icon Studio preset pack")
    if raw.get("version") != PACK_VERSION:
        raise PresetError(f"{origin}: unsupported pack version {raw.get('version')!r}")

    title = str(raw.get("title") or "").strip()
    if not title:
        raise PresetError(f"{origin}: pack title is required")
    pack_id = slugify(str(raw.get("pack") or title))

    entries = raw.get("presets")
    if not isinstance(entries, list):
        raise PresetError(f"{origin}: 'presets' must be a list")
    if len(entries) > MAX_PRESETS_PER_PACK:
        raise PresetError(f"{origin}: at most {MAX_PRESETS_PER_PACK} presets per pack")

    presets: list[Preset] = []
    issues: list[Issue] = []
    seen: set[str] = set()

    for index, entry in enumerate(entries):
        where = f"{origin} presets[{index}]"
        try:
            preset = preset_from_dict(
                entry, pack_id=pack_id, category=title, tag=tag, origin=where
            )
        except PresetError as exc:
            issues.append(Issue(where, str(exc), "error"))
            continue
        if preset.id in seen:
            issues.append(Issue(where, f"duplicate name '{preset.name}', skipped", "error"))
            continue
        seen.add(preset.id)
        presets.append(preset)

    pack = PresetPack(id=pack_id, title=title, presets=tuple(presets), source=tag)
    return pack, issues


def read_pack_file(path: Path, tag: str = "json") -> tuple[PresetPack, list[Issue]]:
    """Read one pack file from disk."""
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise PresetError(f"{path.name}: cannot read: {exc.strerror or exc}") from exc
    except json.JSONDecodeError as exc:
        raise PresetError(f"{path.name}: not valid JSON: {exc}") from exc
    return pack_from_dict(raw, tag=tag, origin=path.name)


def load_pack_folder(folder: Path, tag: str = "json") -> tuple[list[PresetPack], list[Issue]]:
    """Read every *.json pack in a folder. Bad files are reported, never raised."""
    packs: list[PresetPack] = []
    issues: list[Issue] = []
    if not folder.is_dir():
        return packs, issues

    for path in sorted(folder.glob("*.json")):
        try:
            pack, found = read_pack_file(path, tag)
        except PresetError as exc:
            _log.warning("Skipped preset pack: %s", exc)
            issues.append(Issue(path.name, str(exc), "error"))
            continue
        packs.append(pack)
        issues.extend(found)
    return packs, issues


# ----------------------------------------------------------- builder helpers --
def solid(color: str) -> dict[str, Any]:
    """Build a solid fill without a redundant null gradient field."""
    return {"color": color}


def gradient(
    start: str,
    end: str,
    angle: float = 45.0,
    middle: str | None = None,
) -> dict[str, Any]:
    stops: list[dict[str, Any]] = [{"position": 0.0, "color": start}]
    if middle:
        stops.append({"position": 0.5, "color": middle})
    stops.append({"position": 1.0, "color": end})
    return {"color": start, "gradient": {"angle": angle, "stops": stops}}


def drop_shadow(
    *,
    blur: float = 0.05,
    offset_y: float = 0.03,
    offset_x: float = 0.0,
    opacity: float = 0.3,
    color: str = "#000000",
) -> dict[str, Any]:
    return {
        "enabled": True,
        "offset_x": offset_x,
        "offset_y": offset_y,
        "blur": blur,
        "color": color,
        "opacity": opacity,
    }


def layer(
    name: str,
    *,
    shape: str = "rounded",
    fill: dict[str, Any] | None = None,
    border_width: float = 0.0,
    border_color: str = "#FFFFFF",
    padding: float = 0.08,
    overlay: dict[str, Any] | None = None,
    shadow: dict[str, Any] | None = None,
    rotation: float = 0.0,
    scale: float = 1.0,
    offset_x: float = 0.0,
    offset_y: float = 0.0,
    opacity: float = 1.0,
) -> LayerDict:
    """One layer dictionary. Use shape="none" for an overlay-only layer."""
    return {
        "name": name,
        "visible": True,
        "locked": False,
        "opacity": opacity,
        "base": {
            "shape": shape,
            "fill": fill if fill is not None else solid("#5B8DEF"),
            "border": {"width": border_width, "color": border_color},
            "padding": {"amount": padding},
        },
        "overlay": overlay if overlay is not None else {"kind": "none"},
        "effects": {
            "shadow": shadow if shadow is not None else {"enabled": False},
            "transform": {
                "rotation": rotation,
                "scale": scale,
                "offset_x": offset_x,
                "offset_y": offset_y,
            },
        },
    }


def _overlay(kind: str, color: str, scale: float, **fields: Any) -> dict[str, Any]:
    data: dict[str, Any] = {
        "kind": kind,
        "color": color,
        "scale": scale,
        "bold": True,
        "opacity": 1.0,
        "offset_x": 0.0,
        "offset_y": 0.0,
    }
    data.update(fields)
    return data


def text(
    value: str,
    color: str = "#FFFFFF",
    *,
    scale: float = 0.5,
    bold: bool = True,
    font_family: str = "",
    offset_y: float = 0.0,
) -> dict[str, Any]:
    return _overlay("text", color, scale, text=value, bold=bold,
                    font_family=font_family, offset_y=offset_y)


def glyph(char: str, color: str = "#FFFFFF", *, scale: float = 0.6,
          offset_y: float = 0.0) -> dict[str, Any]:
    return _overlay("glyph", color, scale, glyph=char, offset_y=offset_y)


def symbol(name: str, color: str = "#FFFFFF", *, scale: float = 0.5) -> dict[str, Any]:
    """name is one of: sparkle, plus, minus, cross, check, dot."""
    return _overlay("symbol", color, scale, symbol=name)


def image(path: str, *, scale: float = 0.6, color: str = "#FFFFFF") -> dict[str, Any]:
    """Imported SVG, PNG, ICO, JPG or BMP. Relative paths resolve against the asset folder."""
    return _overlay("file", color, scale, file_path=path)


__all__ = [
    "MAX_CANVAS_SIZE",
    "MIN_CANVAS_SIZE",
    "PACK_FORMAT",
    "PACK_VERSION",
    "LayerDict",
    "Preset",
    "PresetError",
    "PresetPack",
    "drop_shadow",
    "glyph",
    "gradient",
    "image",
    "layer",
    "load_pack_folder",
    "make_preset",
    "pack_from_dict",
    "preset_from_dict",
    "read_pack_file",
    "slugify",
    "solid",
    "symbol",
    "text",
]
