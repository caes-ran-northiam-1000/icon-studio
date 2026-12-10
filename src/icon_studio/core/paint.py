"""Fills, gradients, borders, shadows and rectangle fitting.

Colors are the model's #RRGGBB or #RRGGBBAA strings. Qt's QColor reads
8-digit hex as AARRGGBB, so to_qcolor() parses the channels itself to avoid
mixing up the two orders.
"""

from __future__ import annotations

import math
from typing import Final

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import QBrush, QColor, QLinearGradient, QPainter, QPainterPath, QPen

from ..model.style import Fill, Shadow

SHADOW_LAYERS: Final = 8
SHADOW_ALPHA_PER_LAYER: Final = 0.35


def to_qcolor(value: str, opacity: float = 1.0) -> QColor:
    """Convert #RRGGBB or #RRGGBBAA to a QColor, optionally scaling its alpha."""
    digits = value.lstrip("#")
    r = int(digits[0:2], 16)
    g = int(digits[2:4], 16)
    b = int(digits[4:6], 16)
    a = int(digits[6:8], 16) if len(digits) == 8 else 255
    color = QColor(r, g, b, a)
    color.setAlphaF(max(0.0, min(1.0, color.alphaF() * opacity)))
    return color


def rgb_hex(value: str) -> str:
    """Return the #RRGGBB part of a color, dropping any alpha."""
    return "#" + value.lstrip("#")[:6].upper()


def gradient_brush(fill: Fill, rect: QRectF) -> QBrush:
    """Brush for a gradient fill, running at the fill's angle across rect.

    Angle 0 runs left to right, 90 runs top to bottom, and 45 runs from the
    top-left corner to the bottom-right.
    """
    grad_def = fill.gradient
    if grad_def is None:
        return QBrush(to_qcolor(fill.color))

    rad = math.radians(grad_def.angle)
    dx, dy = math.cos(rad), math.sin(rad)
    half = (abs(rect.width() * dx) + abs(rect.height() * dy)) / 2.0
    c = rect.center()

    grad = QLinearGradient(
        QPointF(c.x() - dx * half, c.y() - dy * half),
        QPointF(c.x() + dx * half, c.y() + dy * half),
    )
    for stop in grad_def.stops:
        grad.setColorAt(stop.position, to_qcolor(stop.color))
    return QBrush(grad)


def make_brush(fill: Fill, rect: QRectF) -> QBrush:
    """Brush for any Fill, solid or gradient."""
    return gradient_brush(fill, rect)


def fill_rect(p: QPainter, rect: QRectF, fill: Fill) -> None:
    p.save()
    p.setPen(Qt.NoPen)
    p.setBrush(make_brush(fill, rect))
    p.drawRect(rect)
    p.restore()


def fill_path(p: QPainter, path: QPainterPath, fill: Fill, rect: QRectF) -> None:
    p.setPen(Qt.NoPen)
    p.setBrush(make_brush(fill, rect))
    p.drawPath(path)


def stroke_border(p: QPainter, path: QPainterPath, color: str, width_px: float) -> None:
    """Stroke a path already inset by half the border width, so the stroke sits inside the shape edge."""
    pen = QPen(to_qcolor(color), width_px, Qt.SolidLine, Qt.FlatCap, Qt.MiterJoin)
    p.setPen(pen)
    p.setBrush(Qt.NoBrush)
    p.drawPath(path)


def draw_shadow(p: QPainter, path: QPainterPath, shadow: Shadow, side: float) -> None:
    """Draw a soft drop shadow beneath path.

    Qt has no painter-level Gaussian blur, so the blur is approximated by
    stacking translucent strokes that spread outward. Quality is good for
    icon sizes; for photographic blur you would post-process a QImage.
    """
    if not shadow.enabled or shadow.opacity <= 0.0:
        return

    dx = shadow.offset_x * side
    dy = shadow.offset_y * side
    blur_px = shadow.blur * side
    base_color = shadow.color

    p.save()
    p.translate(dx, dy)
    if blur_px <= 0.0:
        p.setPen(Qt.NoPen)
        p.setBrush(to_qcolor(base_color, shadow.opacity))
        p.drawPath(path)
    else:
        for i in range(SHADOW_LAYERS):
            spread = blur_px * (i + 1) / SHADOW_LAYERS
            color = to_qcolor(base_color, shadow.opacity * SHADOW_ALPHA_PER_LAYER)
            pen = QPen(color, spread * 2.0, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin)
            p.setPen(pen)
            p.setBrush(color)
            p.drawPath(path)
    p.restore()


def fit_rect(target: QRectF, aspect: float) -> QRectF:
    """Largest rectangle with the given width/height ratio that fits in target, centred."""
    if aspect <= 0:
        aspect = 1.0
    if target.width() / max(target.height(), 1e-9) > aspect:
        h = target.height()
        w = h * aspect
    else:
        w = target.width()
        h = w / aspect
    c = target.center()
    return QRectF(c.x() - w / 2.0, c.y() - h / 2.0, w, h)
