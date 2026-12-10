"""Transparency checkerboard drawn behind the preview.

The tile is built once per size and colour pair, then reused as a brush, so
painting a large canvas costs one fillRect.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Final

from PySide6.QtCore import QRectF, Qt
from PySide6.QtGui import QBrush, QColor, QPainter, QPixmap

from ..theme import current_palette

DEFAULT_CELL: Final = 8
_SQUARES: Final = {
    "light": ("#FFFFFF", "#E2E8F0"),
    "dark": ("#2A3345", "#222A3A"),
}


@lru_cache(maxsize=16)
def _tile(cell: int, light: str, dark: str) -> QPixmap:
    tile = QPixmap(cell * 2, cell * 2)
    painter = QPainter(tile)
    painter.fillRect(tile.rect(), QColor(light))
    painter.fillRect(cell, 0, cell, cell, QColor(dark))
    painter.fillRect(0, cell, cell, cell, QColor(dark))
    painter.end()
    return tile


def draw_checkerboard(painter: QPainter, rect: QRectF, cell: int = DEFAULT_CELL) -> None:
    """Fill rect with the transparency pattern for the current theme."""
    light, dark = _SQUARES.get(current_palette().name, _SQUARES["light"])
    painter.save()
    painter.setPen(Qt.NoPen)
    painter.setBrush(QBrush(_tile(max(2, int(cell)), light, dark)))
    painter.drawRect(rect)
    painter.restore()
