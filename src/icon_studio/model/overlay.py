"""Overlay content drawn on top of a layer's base shape.

An overlay is one of: text, a Unicode glyph, a built-in symbol, or an
imported image file (SVG, PNG, ICO, JPG, BMP). The renderer decides how each
kind is drawn; this module only describes what to draw.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Final

from .style import Copyable, clamp, coerce_enum, normalize_color

MAX_TEXT_LENGTH: Final = 3
SCALE_MIN_OVERLAY: Final = 0.05
OFFSET_LIMIT_OVERLAY: Final = 0.5


class OverlayKind(str, Enum):
    NONE = "none"
    TEXT = "text"
    GLYPH = "glyph"
    SYMBOL = "symbol"
    FILE = "file"


class Symbol(str, Enum):
    """Built-in vector symbols. The renderer draws each one."""

    SPARKLE = "sparkle"
    PLUS = "plus"
    MINUS = "minus"
    CROSS = "cross"
    CHECK = "check"
    DOT = "dot"


@dataclass
class Overlay(Copyable):
    kind: OverlayKind = OverlayKind.NONE
    text: str = ""                 # up to MAX_TEXT_LENGTH characters
    glyph: str = "★"               # one character
    symbol: Symbol = Symbol.SPARKLE
    file_path: str = ""            # absolute, or relative to the project folder
    color: str = "#FFFFFF"
    font_family: str = ""          # empty means the system default
    bold: bool = True
    scale: float = 0.5             # fraction of the base shape's inner box
    offset_x: float = 0.0          # fraction of the inner box
    offset_y: float = 0.0
    opacity: float = 1.0

    def __post_init__(self) -> None:
        self.kind = coerce_enum(OverlayKind, self.kind)
        self.symbol = coerce_enum(Symbol, self.symbol)
        self.text = (self.text or "").strip()[:MAX_TEXT_LENGTH]
        self.glyph = (self.glyph or "").strip()[:1]
        self.color = normalize_color(self.color)
        self.font_family = (self.font_family or "").strip()
        self.file_path = str(self.file_path or "")
        self.bold = bool(self.bold)
        self.scale = clamp(self.scale, SCALE_MIN_OVERLAY, 1.0)
        self.offset_x = clamp(self.offset_x, -OFFSET_LIMIT_OVERLAY, OFFSET_LIMIT_OVERLAY)
        self.offset_y = clamp(self.offset_y, -OFFSET_LIMIT_OVERLAY, OFFSET_LIMIT_OVERLAY)
        self.opacity = clamp(self.opacity, 0.0, 1.0)

    @property
    def has_content(self) -> bool:
        """True when the overlay has something to draw."""
        if self.kind is OverlayKind.NONE:
            return False
        if self.kind is OverlayKind.TEXT:
            return bool(self.text)
        if self.kind is OverlayKind.GLYPH:
            return bool(self.glyph)
        if self.kind is OverlayKind.FILE:
            return bool(self.file_path)
        return True  # symbols always have content
