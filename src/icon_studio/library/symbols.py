"""Built-in vector symbols and SVG symbol files. Pure Python: no Qt imports.

Vector symbols are the Symbol enum from model/overlay.py, drawn by
core/geometry.py. Each one gets display metadata here, so the UI can show a
label and category without knowing the enum.

File symbols are SVG files in data/symbols/. A subfolder becomes a category.
The overlay stores the file's path, and core/renderer.py draws it like any
other SVG overlay.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Final

from ..config import SYMBOL_DIR
from ..model.overlay import Symbol


@dataclass(frozen=True)
class SymbolInfo:
    symbol: Symbol
    label: str
    category: str
    description: str
    tags: tuple[str, ...] = ()


@dataclass(frozen=True)
class FileSymbol:
    path: Path
    name: str
    category: str

    @property
    def is_file(self) -> bool:
        return True


VECTOR_SYMBOLS: Final[tuple[SymbolInfo, ...]] = (
    SymbolInfo(Symbol.SPARKLE, "Sparkle", "Marks",
               "Four-point sparkle for AI and magic features.", ("ai", "magic")),
    SymbolInfo(Symbol.DOT, "Dot", "Marks",
               "Solid dot for live or status indicators.", ("status", "live")),
    SymbolInfo(Symbol.PLUS, "Plus", "Actions",
               "Plus sign for add or create.", ("add", "new")),
    SymbolInfo(Symbol.MINUS, "Minus", "Actions",
               "Minus sign for remove or collapse.", ("remove", "subtract")),
    SymbolInfo(Symbol.CROSS, "Cross", "Actions",
               "Cross for close or cancel.", ("close", "x", "cancel")),
    SymbolInfo(Symbol.CHECK, "Check", "Status",
               "Check mark for done or success.", ("done", "ok", "success")),
)

_BY_SYMBOL: Final = {info.symbol: info for info in VECTOR_SYMBOLS}


def vector_symbols(category: str | None = None) -> list[SymbolInfo]:
    return [s for s in VECTOR_SYMBOLS if category is None or s.category == category]


def symbol_info(symbol: Symbol) -> SymbolInfo:
    """Metadata for a Symbol. Raises KeyError if a new enum member has none yet."""
    return _BY_SYMBOL[symbol]


def missing_symbol_info() -> list[Symbol]:
    """Enum members that still need an entry in VECTOR_SYMBOLS. Useful in tests."""
    return [s for s in Symbol if s not in _BY_SYMBOL]


def _prettify(stem: str) -> str:
    return stem.replace("-", " ").replace("_", " ").strip().title() or "Symbol"


def file_symbols(folder: Path = SYMBOL_DIR) -> list[FileSymbol]:
    """SVG files in data/symbols, including subfolders. Hidden files are skipped."""
    if not folder.is_dir():
        return []

    found: list[FileSymbol] = []
    for path in sorted(folder.rglob("*.svg")):
        relative = path.relative_to(folder)
        if any(part.startswith(".") for part in relative.parts):
            continue
        category = _prettify(relative.parts[0]) if len(relative.parts) > 1 else "Symbols"
        found.append(FileSymbol(path=path, name=_prettify(path.stem), category=category))
    return found


def search_symbols(
    query: str,
    folder: Path = SYMBOL_DIR,
) -> list[SymbolInfo | FileSymbol]:
    """Vector symbols and file symbols whose name, category or tags match the query."""
    needle = query.strip().lower()
    results: list[SymbolInfo | FileSymbol] = []
    for info in VECTOR_SYMBOLS:
        haystack = " ".join([info.label, info.category, info.description, *info.tags]).lower()
        if not needle or needle in haystack:
            results.append(info)
    for item in file_symbols(folder):
        haystack = f"{item.name} {item.category}".lower()
        if not needle or needle in haystack:
            results.append(item)
    return results
