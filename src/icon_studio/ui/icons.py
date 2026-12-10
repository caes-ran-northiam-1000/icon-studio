"""Toolbar and button icons, drawn with QPainter so they stay crisp and take the theme colour.

Drawing uses normalized coordinates (0..1 across the icon), so each icon is
defined once and scales to any size. make_icon() caches results, so calling it
during a repaint is cheap. An unknown name raises KeyError right away, so a
typo shows up in testing rather than as a blank button.
"""

from __future__ import annotations

from collections.abc import Callable
from functools import lru_cache
from typing import Final

from PySide6.QtCore import QPointF, QRectF, Qt
from PySide6.QtGui import QColor, QIcon, QPainter, QPainterPath, QPen, QPixmap

from ..core.geometry import symbol_path
from ..model.overlay import Symbol

STROKE_RATIO: Final = 0.085
INSET_RATIO: Final = 0.1

Drawer = Callable[[QPainter, QRectF], None]


def _pt(r: QRectF, x: float, y: float) -> QPointF:
    return QPointF(r.left() + x * r.width(), r.top() + y * r.height())


def _rect(r: QRectF, x: float, y: float, w: float, h: float) -> QRectF:
    return QRectF(r.left() + x * r.width(), r.top() + y * r.height(),
                  w * r.width(), h * r.height())


def _line(p: QPainter, r: QRectF, a: tuple[float, float], b: tuple[float, float]) -> None:
    p.drawLine(_pt(r, *a), _pt(r, *b))


def _polyline(p: QPainter, r: QRectF, points: list[tuple[float, float]]) -> None:
    path = QPainterPath(_pt(r, *points[0]))
    for point in points[1:]:
        path.lineTo(_pt(r, *point))
    p.drawPath(path)


def _box(p: QPainter, r: QRectF, x: float, y: float, w: float, h: float,
         radius: float = 0.12) -> None:
    rect = _rect(r, x, y, w, h)
    p.drawRoundedRect(rect, radius * r.width(), radius * r.width())


def _dot(p: QPainter, r: QRectF, x: float, y: float, radius: float) -> None:
    pen = p.pen()
    p.setPen(Qt.NoPen)
    p.setBrush(pen.color())
    p.drawEllipse(_pt(r, x, y), radius * r.width(), radius * r.width())
    p.setPen(pen)
    p.setBrush(Qt.NoBrush)


def _arc_around_centre(p: QPainter, r: QRectF, radius: float,
                       start: float, span: float) -> None:
    rect = _rect(r, 0.5 - radius, 0.5 - radius, radius * 2, radius * 2)
    p.drawArc(rect, int(start * 16), int(span * 16))


# ----------------------------------------------------------------- drawers --
def _plus(p: QPainter, r: QRectF) -> None:
    _line(p, r, (0.5, 0.2), (0.5, 0.8))
    _line(p, r, (0.2, 0.5), (0.8, 0.5))


def _minus(p: QPainter, r: QRectF) -> None:
    _line(p, r, (0.2, 0.5), (0.8, 0.5))


def _close(p: QPainter, r: QRectF) -> None:
    _line(p, r, (0.25, 0.25), (0.75, 0.75))
    _line(p, r, (0.75, 0.25), (0.25, 0.75))


def _check(p: QPainter, r: QRectF) -> None:
    _polyline(p, r, [(0.2, 0.52), (0.42, 0.74), (0.8, 0.28)])


def _chevron_down(p: QPainter, r: QRectF) -> None:
    _polyline(p, r, [(0.25, 0.4), (0.5, 0.65), (0.75, 0.4)])


def _undo(p: QPainter, r: QRectF) -> None:
    path = QPainterPath(_pt(r, 0.72, 0.74))
    path.cubicTo(_pt(r, 0.72, 0.42), _pt(r, 0.58, 0.3), _pt(r, 0.3, 0.3))
    p.drawPath(path)
    _polyline(p, r, [(0.46, 0.16), (0.3, 0.3), (0.46, 0.44)])


def _redo(p: QPainter, r: QRectF) -> None:
    path = QPainterPath(_pt(r, 0.28, 0.74))
    path.cubicTo(_pt(r, 0.28, 0.42), _pt(r, 0.42, 0.3), _pt(r, 0.7, 0.3))
    p.drawPath(path)
    _polyline(p, r, [(0.54, 0.16), (0.7, 0.3), (0.54, 0.44)])


def _save(p: QPainter, r: QRectF) -> None:
    _box(p, r, 0.18, 0.18, 0.64, 0.64, 0.14)
    _line(p, r, (0.34, 0.62), (0.66, 0.62))


def _folder(p: QPainter, r: QRectF) -> None:
    path = QPainterPath(_pt(r, 0.14, 0.28))
    for point in [(0.42, 0.28), (0.5, 0.38), (0.86, 0.38), (0.86, 0.76), (0.14, 0.76)]:
        path.lineTo(_pt(r, *point))
    path.closeSubpath()
    p.drawPath(path)


def _mic(p: QPainter, r: QRectF) -> None:
    _box(p, r, 0.36, 0.12, 0.28, 0.46, 0.14)
    p.drawArc(_rect(r, 0.24, 0.36, 0.52, 0.4), 180 * 16, 180 * 16)
    _line(p, r, (0.5, 0.76), (0.5, 0.88))


def _speaker(p: QPainter, r: QRectF) -> None:
    path = QPainterPath(_pt(r, 0.12, 0.38))
    for point in [(0.3, 0.38), (0.5, 0.2), (0.5, 0.8), (0.3, 0.62), (0.12, 0.62)]:
        path.lineTo(_pt(r, *point))
    path.closeSubpath()
    p.drawPath(path)
    _arc_around_centre(p, r, 0.14, -60, 120)
    _arc_around_centre(p, r, 0.26, -60, 120)


def _send(p: QPainter, r: QRectF) -> None:
    _line(p, r, (0.5, 0.82), (0.5, 0.2))
    _polyline(p, r, [(0.26, 0.44), (0.5, 0.2), (0.74, 0.44)])


def _trash(p: QPainter, r: QRectF) -> None:
    _line(p, r, (0.2, 0.3), (0.8, 0.3))
    _line(p, r, (0.42, 0.2), (0.58, 0.2))
    _box(p, r, 0.28, 0.32, 0.44, 0.5, 0.06)
    _line(p, r, (0.42, 0.42), (0.42, 0.7))
    _line(p, r, (0.58, 0.42), (0.58, 0.7))


def _duplicate(p: QPainter, r: QRectF) -> None:
    _polyline(p, r, [(0.22, 0.6), (0.22, 0.22), (0.6, 0.22)])
    _box(p, r, 0.32, 0.32, 0.46, 0.46, 0.1)


def _sparkle(p: QPainter, r: QRectF) -> None:
    path, _filled = symbol_path(Symbol.SPARKLE, _rect(r, 0.12, 0.12, 0.76, 0.76))
    pen = p.pen()
    p.setPen(Qt.NoPen)
    p.setBrush(pen.color())
    p.drawPath(path)
    p.setPen(pen)
    p.setBrush(Qt.NoBrush)


def _eye(p: QPainter, r: QRectF) -> None:
    path = QPainterPath(_pt(r, 0.08, 0.5))
    path.quadTo(_pt(r, 0.5, 0.12), _pt(r, 0.92, 0.5))
    path.quadTo(_pt(r, 0.5, 0.88), _pt(r, 0.08, 0.5))
    p.drawPath(path)
    _dot(p, r, 0.5, 0.5, 0.12)


def _more(p: QPainter, r: QRectF) -> None:
    for x in (0.2, 0.5, 0.8):
        _dot(p, r, x, 0.5, 0.07)


_DRAWERS: Final[dict[str, Drawer]] = {
    "plus": _plus,
    "minus": _minus,
    "close": _close,
    "check": _check,
    "chevron_down": _chevron_down,
    "undo": _undo,
    "redo": _redo,
    "save": _save,
    "folder": _folder,
    "mic": _mic,
    "speaker": _speaker,
    "send": _send,
    "trash": _trash,
    "duplicate": _duplicate,
    "sparkle": _sparkle,
    "eye": _eye,
    "more": _more,
}


def available_icons() -> list[str]:
    return sorted(_DRAWERS)


@lru_cache(maxsize=512)
def make_icon(name: str, color: str = "#000000", size: int = 20) -> QIcon:
    """A QIcon for name, stroked in color. Raises KeyError for unknown names."""
    drawer = _DRAWERS[name]

    pixmap = QPixmap(size, size)
    pixmap.fill(Qt.transparent)

    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.Antialiasing, True)
    pen = QPen(QColor(color), max(1.2, size * STROKE_RATIO),
               Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin)
    painter.setPen(pen)
    painter.setBrush(Qt.NoBrush)

    inset = size * INSET_RATIO
    drawer(painter, QRectF(inset, inset, size - 2 * inset, size - 2 * inset))
    painter.end()
    return QIcon(pixmap)
