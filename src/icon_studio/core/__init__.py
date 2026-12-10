"""Drawing, rendering, export and history services.

The public convenience exports are loaded lazily. This keeps model-adjacent
utilities such as naming and undo importable without Qt, while preserving the
usual ``from icon_studio.core import ExportOptions`` API for GUI applications.
"""

from __future__ import annotations

from importlib import import_module
from typing import Final

_EXPORTS: Final[dict[str, tuple[str, str]]] = {
    "ExportOptions": (".exporter", "ExportOptions"),
    "ExportReport": (".exporter", "ExportReport"),
    "export_job": (".exporter", "export_job"),
    "render_image": (".exporter", "render_image"),
    "write_target": (".exporter", "write_target"),
    "load_bundled_fonts": (".fonts", "load_bundled_fonts"),
    "shape_path": (".geometry", "shape_path"),
    "symbol_path": (".geometry", "symbol_path"),
    "Resolved": (".naming", "Resolved"),
    "check_folder": (".naming", "check_folder"),
    "resolve_plan": (".naming", "resolve_plan"),
    "unique_path": (".naming", "unique_path"),
    "RenderOptions": (".renderer", "RenderOptions"),
    "layer_bounds": (".renderer", "layer_bounds"),
    "render_document": (".renderer", "render_document"),
    "render_layer": (".renderer", "render_layer"),
    "clear_asset_cache": (".svg_tools", "clear_cache"),
    "UndoStack": (".undo", "UndoStack"),
}

__all__ = sorted(_EXPORTS)


def __getattr__(name: str):
    target = _EXPORTS.get(name)
    if target is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    module_name, attribute = target
    value = getattr(import_module(module_name, __name__), attribute)
    globals()[name] = value
    return value


def __dir__() -> list[str]:
    return sorted(set(globals()) | set(__all__))
