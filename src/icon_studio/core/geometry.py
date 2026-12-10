"""Shape and symbol outlines as QPainterPath. Pure geometry, no painting.

Every function takes a rectangle and returns a path that fits inside it.
Callers handle fill, stroke, and padding. Paths are built at the rectangle's
own scale, so the same function serves the preview and a 1024 px export.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Final

from PySide6.QtCore import QPointF, QRectF
from PySide6.QtGui import QPainterPath

from ..model.overlay import Symbol
from ..model.style import Shape

ROUNDED_RATIO: Final = 0.22       # corner radius as a fraction of width
SQUIRCLE_EXPONENT: Final = 5.0    # 2 is an ellipse; higher is squarer
SQUIRCLE_STEPS: Final = 180
STAR_POINTS: Final = 5
STAR_INNER_RATIO: Final = 0.5
BADGE_BUMPS: Final = 12
BADGE_DEPTH: Final = 0.06         # bump height as a fraction of radius
BADGE_STEPS: Final = 144
HEX_SIDES: Final = 6


def _polygon(points: Sequence[tuple[float, float]]) -> QPainterPath:
    path = QPainterPath()
    if not points:
        return path
    path.moveTo(QPointF(*points[0]))
    for x, y in points[1:]:
        path.lineTo(QPointF(x, y))
    path.closeSubpath()
    return path


def _sign_pow(value: float, exponent: float) -> float:
    """Signed power: keeps the sign of value while raising its magnitude."""
    return math.copysign(abs(value) ** exponent, value)


def _superellipse_points(
    cx: float, cy: float, rx: float, ry: float, n: float, steps: int
) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in range(steps):
        t = 2.0 * math.pi * i / steps
        x = cx + rx * _sign_pow(math.cos(t), 2.0 / n)
        y = cy + ry * _sign_pow(math.sin(t), 2.0 / n)
        pts.append((x, y))
    return pts


def _star_points(cx: float, cy: float, rx: float, ry: float) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    total = STAR_POINTS * 2
    for i in range(total):
        radius = 1.0 if i % 2 == 0 else STAR_INNER_RATIO
        angle = -math.pi / 2 + i * math.pi / STAR_POINTS
        pts.append((cx + rx * radius * math.cos(angle), cy + ry * radius * math.sin(angle)))
    return pts


def _badge_points(cx: float, cy: float, rx: float, ry: float) -> list[tuple[float, float]]:
    pts: list[tuple[float, float]] = []
    for i in range(BADGE_STEPS):
        a = 2.0 * math.pi * i / BADGE_STEPS
        # The radial scallop is normalised by its outer peak.  Without this,
        # the original 1 + depth*cos(...) multiplier reaches 1 + depth and
        # expands beyond the requested rectangle (for a 100 px rect, by 3 px
        # on every side).  Normalising keeps the visual proportions while
        # guaranteeing every sampled point stays within the supplied bounds.
        k = (1.0 + BADGE_DEPTH * math.cos(BADGE_BUMPS * a)) / (1.0 + BADGE_DEPTH)
        pts.append((cx + rx * k * math.cos(a), cy + ry * k * math.sin(a)))
    return pts


def shape_path(shape: Shape, rect: QRectF) -> QPainterPath:
    """Return the outline of a base shape fitted into rect.

    Shape.NONE returns an empty path, so overlay-only layers draw no base.
    """
    cx, cy = rect.center().x(), rect.center().y()
    rx, ry = rect.width() / 2.0, rect.height() / 2.0

    if shape is Shape.NONE:
        return QPainterPath()

    if shape is Shape.ROUNDED:
        path = QPainterPath()
        path.addRoundedRect(rect, rect.width() * ROUNDED_RATIO, rect.height() * ROUNDED_RATIO)
        return path

    if shape is Shape.SQUARE:
        path = QPainterPath()
        path.addRect(rect)
        return path

    if shape is Shape.CIRCLE:
        path = QPainterPath()
        path.addEllipse(rect)
        return path

    if shape is Shape.SQUIRCLE:
        return _polygon(
            _superellipse_points(cx, cy, rx, ry, SQUIRCLE_EXPONENT, SQUIRCLE_STEPS)
        )

    if shape is Shape.DIAMOND:
        return _polygon([
            (cx, rect.top()),
            (rect.right(), cy),
            (cx, rect.bottom()),
            (rect.left(), cy),
        ])

    if shape is Shape.HEXAGON:
        pts = [
            (cx + rx * math.cos(math.radians(-90 + k * 360 / HEX_SIDES)),
             cy + ry * math.sin(math.radians(-90 + k * 360 / HEX_SIDES)))
            for k in range(HEX_SIDES)
        ]
        return _polygon(pts)

    if shape is Shape.STAR:
        return _polygon(_star_points(cx, cy, rx, ry))

    if shape is Shape.BADGE:
        return _polygon(_badge_points(cx, cy, rx, ry))

    raise ValueError(f"Unknown shape: {shape!r}")


def symbol_path(symbol: Symbol, rect: QRectF) -> tuple[QPainterPath, bool]:
    """Return (path, filled) for a built-in symbol fitted into rect.

    filled=True means the caller should fill the path. filled=False means the
    path is made of strokes, and the caller should stroke it with a round-capped
    pen about 12% of the rectangle's width.
    """
    cx, cy = rect.center().x(), rect.center().y()
    h = min(rect.width(), rect.height()) / 2.0
    path = QPainterPath()

    if symbol is Symbol.SPARKLE:
        path.moveTo(cx, cy - h)
        path.quadTo(cx, cy, cx + h, cy)
        path.quadTo(cx, cy, cx, cy + h)
        path.quadTo(cx, cy, cx - h, cy)
        path.quadTo(cx, cy, cx, cy - h)
        return path, True

    if symbol is Symbol.DOT:
        path.addEllipse(QPointF(cx, cy), h * 0.5, h * 0.5)
        return path, True

    if symbol is Symbol.PLUS:
        k = h * 0.7
        path.moveTo(cx - k, cy)
        path.lineTo(cx + k, cy)
        path.moveTo(cx, cy - k)
        path.lineTo(cx, cy + k)
        return path, False

    if symbol is Symbol.MINUS:
        k = h * 0.7
        path.moveTo(cx - k, cy)
        path.lineTo(cx + k, cy)
        return path, False

    if symbol is Symbol.CROSS:
        k = h * 0.6
        path.moveTo(cx - k, cy - k)
        path.lineTo(cx + k, cy + k)
        path.moveTo(cx + k, cy - k)
        path.lineTo(cx - k, cy + k)
        return path, False

    if symbol is Symbol.CHECK:
        path.moveTo(cx - h * 0.7, cy)
        path.lineTo(cx - h * 0.2, cy + h * 0.5)
        path.lineTo(cx + h * 0.7, cy - h * 0.5)
        return path, False

    raise ValueError(f"Unknown symbol: {symbol!r}")
