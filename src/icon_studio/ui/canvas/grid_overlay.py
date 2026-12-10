"""Guides drawn over the preview: pixel grid, safe area and selection box."""

from __future__ import annotations

from typing import Final

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import QColor, QPainter, QPen

from ...config import DEFAULT_PADDING
from ..theme import current_palette

MIN_GRID_STEP_PX: Final = 6.0
HANDLE_PX: Final = 6.0


def draw_pixel_grid(painter: QPainter, rect: QRectF, pixels: int) -> None:
    """One line per canvas pixel. Skipped when the grid would be too dense to read."""
    if pixels <= 0:
        return
    step = rect.width() / pixels
    if step < MIN_GRID_STEP_PX:
        return

    colour = QColor(current_palette().muted)
    colour.setAlpha(70)
    painter.save()
    painter.setPen(QPen(colour, 0.5))

    x = rect.left()
    while x <= rect.right() + 0.5:
        painter.drawLine(QPointF(x, rect.top()), QPointF(x, rect.bottom()))
        x += step

    y = rect.top()
    while y <= rect.bottom() + 0.5:
        painter.drawLine(QPointF(rect.left(), y), QPointF(rect.right(), y))
        y += step

    painter.restore()


def draw_safe_area(painter: QPainter, rect: QRectF, padding: float = DEFAULT_PADDING) -> None:
    """Dashed rectangle inset by the default padding, showing where artwork should sit."""
    side = min(rect.width(), rect.height())
    inset = side * padding
    guide = rect.adjusted(inset, inset, -inset, -inset)

    colour = QColor(current_palette().accent)
    colour.setAlpha(160)
    painter.save()
    painter.setPen(QPen(colour, 1, Qt.DashLine))
    painter.setBrush(Qt.NoBrush)
    painter.drawRect(guide)
    painter.restore()


def draw_selection_box(painter: QPainter, bounds: QRectF) -> None:
    """Dashed outline with corner handles around the selected layer."""
    palette = current_palette()
    accent = palette.qcolor("accent")

    painter.save()
    painter.setPen(QPen(accent, 1.5, Qt.DashLine))
    painter.setBrush(Qt.NoBrush)
    painter.drawRect(bounds)

    painter.setPen(QPen(accent, 1))
    painter.setBrush(palette.qcolor("surface"))
    half = HANDLE_PX / 2
    for corner in (bounds.topLeft(), bounds.topRight(),
                   bounds.bottomLeft(), bounds.bottomRight()):
        painter.drawRect(QRectF(corner.x() - half, corner.y() - half, HANDLE_PX, HANDLE_PX))
    painter.restore()
