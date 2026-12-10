"""Font loading, glyph coverage checks, and font fitting.

Bundled fonts from data/fonts load once at startup, so exports look the same
on every machine. When a font lacks a character, the lookup walks a list of
fallback families that usually carry symbols and emoji.

Qt requires a QGuiApplication before font queries work. Tests should use the
offscreen platform.
"""

from __future__ import annotations

import logging
from functools import lru_cache
from pathlib import Path
from typing import Final

from PySide6.QtGui import QFont, QFontDatabase, QFontMetrics, QFontMetricsF

from ..config import FONT_DIR

_log = logging.getLogger("icon_studio.core.fonts")

FALLBACK_FAMILIES: Final = (
    "Apple Color Emoji",
    "Segoe UI Symbol",
    "Noto Sans Symbols 2",
    "DejaVu Sans",
    "Arial Unicode MS",
)
MIN_PIXEL_SIZE: Final = 4
FONT_SUFFIXES: Final = frozenset({".ttf", ".otf", ".ttc"})

_bundled_loaded = False
_families_cache: list[str] | None = None


def load_bundled_fonts() -> list[str]:
    """Register fonts from data/fonts. Safe to call repeatedly. Returns their families."""
    global _bundled_loaded, _families_cache
    if _bundled_loaded:
        return []
    _bundled_loaded = True

    loaded: list[str] = []
    if not FONT_DIR.is_dir():
        return loaded

    for path in sorted(FONT_DIR.iterdir()):
        if path.suffix.lower() not in FONT_SUFFIXES:
            continue
        font_id = QFontDatabase.addApplicationFont(str(path))
        if font_id == -1:
            _log.warning("Could not load font %s", path)
            continue
        loaded.extend(QFontDatabase.applicationFontFamilies(font_id))

    _families_cache = None
    has_glyph.cache_clear()
    family_for_glyph.cache_clear()
    _log.debug("Loaded bundled fonts: %s", loaded)
    return loaded


def available_families() -> list[str]:
    """Every font family known to the system and the bundled set."""
    global _families_cache
    if _families_cache is None:
        _families_cache = list(QFontDatabase.families())
    return _families_cache


@lru_cache(maxsize=2048)
def has_glyph(family: str, char: str) -> bool:
    """True if the family is installed and contains the character."""
    if not char:
        return False
    if family and family not in available_families():
        return False
    metrics = QFontMetrics(QFont(family)) if family else QFontMetrics(QFont())
    return bool(metrics.inFontUcs4(ord(char[0])))


@lru_cache(maxsize=2048)
def family_for_glyph(char: str, preferred: str = "") -> str:
    """Pick the first family that can draw char: preferred, then fallbacks.

    Returns preferred (or empty for the system default) if nothing matches.
    """
    candidates = [preferred, *FALLBACK_FAMILIES] if preferred else list(FALLBACK_FAMILIES)
    for family in candidates:
        if has_glyph(family, char):
            return family
    return preferred


def make_font(family: str, pixel_size: int, bold: bool) -> QFont:
    """Build a font with a fallback chain, so missing glyphs still draw."""
    font = QFont()
    families = [family, *FALLBACK_FAMILIES] if family else list(FALLBACK_FAMILIES)
    font.setFamilies(families)
    font.setPixelSize(max(MIN_PIXEL_SIZE, int(pixel_size)))
    font.setWeight(QFont.Bold if bold else QFont.Normal)
    return font


def fit_font(text: str, family: str, bold: bool, width: float, height: float) -> QFont:
    """Largest font whose text fits a box of width x height, with a small margin."""
    if not text:
        return make_font(family, MIN_PIXEL_SIZE, bold)

    max_w = width * 0.92
    max_h = height * 0.92
    px = max(MIN_PIXEL_SIZE, int(height))
    font = make_font(family, px, bold)

    for _ in range(200):
        font = make_font(family, px, bold)
        rect = QFontMetricsF(font).tightBoundingRect(text)
        if (rect.width() <= max_w and rect.height() <= max_h) or px <= MIN_PIXEL_SIZE:
            break
        px -= max(1, px // 16)
    return font
