"""Catalogs and assets: Unicode glyphs, vector symbols, Iconify and images.

Exports are lazy because glyph search and the symbol catalogue are pure data;
loading them should not import Qt's image classes until an asset is requested.
"""

from __future__ import annotations

from importlib import import_module
from typing import Final

_EXPORTS: Final[dict[str, tuple[str, str]]] = {
    "ASSET_ROOT": (".assets", "ASSET_ROOT"),
    "AssetError": (".assets", "AssetError"),
    "AssetInfo": (".assets", "AssetInfo"),
    "AssetRegistry": (".assets", "AssetRegistry"),
    "Glyph": (".glyphs", "Glyph"),
    "GlyphCatalog": (".glyphs", "GlyphCatalog"),
    "default_catalog": (".glyphs", "default_catalog"),
    "glyph_from_dict": (".glyphs", "glyph_from_dict"),
    "ICONIFY_DIR": (".iconify", "ICONIFY_DIR"),
    "Attribution": (".iconify", "Attribution"),
    "IconifyError": (".iconify", "IconifyError"),
    "IconRef": (".iconify", "IconRef"),
    "attribution_markdown": (".iconify", "attribution_markdown"),
    "fetch_svg": (".iconify", "fetch_svg"),
    "import_icon": (".iconify", "import_icon"),
    "sanitize_svg": (".iconify", "sanitize_svg"),
    "FileSymbol": (".symbols", "FileSymbol"),
    "SymbolInfo": (".symbols", "SymbolInfo"),
    "file_symbols": (".symbols", "file_symbols"),
    "missing_symbol_info": (".symbols", "missing_symbol_info"),
    "symbol_info": (".symbols", "symbol_info"),
    "vector_symbols": (".symbols", "vector_symbols"),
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
