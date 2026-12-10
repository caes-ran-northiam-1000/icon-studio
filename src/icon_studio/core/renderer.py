"""Paints a document, or one layer, into any QPainter.

This is the single drawing path. The preview widget and the exporter both call
render_document(), so what you see is what gets written to disk.

Coordinates: the caller passes a rectangle for the whole canvas. Padding,
border, overlay and transform values are fractions of its smaller side, so one
document scales cleanly from 16 px to 1024 px.

Paint order inside a layer:
    1. transform (rotation, scale, offset) around the canvas centre
    2. shadow, then base fill, then border
    3. overlay (text, glyph, symbol or file)
Layers are drawn bottom to top, in the order the document stores them.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from PySide6.QtCore import QRectF, Qt
from PySide6.QtGui import QPainter, QPen

from ..model.document import IconDocument
from ..model.layer import Layer
from ..model.overlay import Overlay, OverlayKind
from . import fonts, geometry, paint, svg_tools

SYMBOL_STROKE_RATIO = 0.12


@dataclass(frozen=True)
class RenderOptions:
    """Settings that affect drawing but not the document itself."""

    asset_dir: Path | None = None   # folder for relative overlay file paths


def _side(rect: QRectF) -> float:
    return min(rect.width(), rect.height())


def _padded_box(layer: Layer, rect: QRectF) -> QRectF:
    pad = layer.base.padding.amount * _side(rect)
    return rect.adjusted(pad, pad, -pad, -pad)


def layer_bounds(layer: Layer, rect: QRectF) -> QRectF:
    """Area a layer occupies inside the canvas, after padding. Use it for selection handles."""
    return _padded_box(layer, rect)


def _overlay_box(overlay: Overlay, shape_rect: QRectF, side: float) -> QRectF:
    size = min(shape_rect.width(), shape_rect.height()) * overlay.scale
    c = shape_rect.center()
    cx = c.x() + overlay.offset_x * side
    cy = c.y() + overlay.offset_y * side
    return QRectF(cx - size / 2.0, cy - size / 2.0, size, size)


def _draw_text(p: QPainter, overlay: Overlay, box: QRectF, family: str, text: str) -> None:
    font = fonts.fit_font(text, family, overlay.bold, box.width(), box.height())
    p.setFont(font)
    p.setPen(QPen(paint.to_qcolor(overlay.color)))
    p.setBrush(Qt.NoBrush)
    p.drawText(box, Qt.AlignCenter, text)


def _draw_symbol(p: QPainter, overlay: Overlay, box: QRectF) -> None:
    path, filled = geometry.symbol_path(overlay.symbol, box)
    color = paint.to_qcolor(overlay.color)
    if filled:
        p.setPen(Qt.NoPen)
        p.setBrush(color)
    else:
        width = min(box.width(), box.height()) * SYMBOL_STROKE_RATIO
        p.setPen(QPen(color, width, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
        p.setBrush(Qt.NoBrush)
    p.drawPath(path)


def _draw_file(p: QPainter, overlay: Overlay, box: QRectF, opts: RenderOptions) -> None:
    path = svg_tools.resolve_asset(overlay.file_path, opts.asset_dir)
    if path is None:
        return

    if svg_tools.is_svg(path):
        renderer = svg_tools.svg_renderer(path, tint=overlay.color)
        if renderer is None:
            return
        size = renderer.defaultSize()
        aspect = size.width() / size.height() if size.height() else 1.0
        renderer.render(p, paint.fit_rect(box, aspect))
        return

    image = svg_tools.load_raster(path)
    if image is None:
        return
    aspect = image.width() / image.height() if image.height() else 1.0
    p.drawImage(paint.fit_rect(box, aspect), image)


def _draw_overlay(p: QPainter, overlay: Overlay, shape_rect: QRectF,
                  side: float, opts: RenderOptions) -> None:
    if not overlay.has_content:
        return

    box = _overlay_box(overlay, shape_rect, side)
    p.save()
    p.setOpacity(p.opacity() * overlay.opacity)

    if overlay.kind is OverlayKind.TEXT:
        family = overlay.font_family
        _draw_text(p, overlay, box, family, overlay.text)
    elif overlay.kind is OverlayKind.GLYPH:
        family = fonts.family_for_glyph(overlay.glyph, overlay.font_family)
        _draw_text(p, overlay, box, family, overlay.glyph)
    elif overlay.kind is OverlayKind.SYMBOL:
        _draw_symbol(p, overlay, box)
    elif overlay.kind is OverlayKind.FILE:
        _draw_file(p, overlay, box, opts)

    p.restore()


def render_layer(layer: Layer, p: QPainter, rect: QRectF,
                 opts: RenderOptions | None = None) -> None:
    """Paint one layer into rect. Hidden or empty layers draw nothing."""
    if not layer.visible or layer.opacity <= 0.0 or layer.is_empty:
        return

    opts = opts or RenderOptions()
    side = _side(rect)
    base = layer.base
    fx = layer.effects
    tr = fx.transform
    centre = rect.center()

    p.save()
    p.setOpacity(p.opacity() * layer.opacity)

    # Transform around the canvas centre: offset, then rotate and scale.
    p.translate(centre.x() + tr.offset_x * side, centre.y() + tr.offset_y * side)
    p.rotate(tr.rotation)
    p.scale(tr.scale, tr.scale)
    p.translate(-centre.x(), -centre.y())

    box = _padded_box(layer, rect)
    border_px = base.border.width * side if base.border.enabled else 0.0
    shape_rect = box.adjusted(border_px / 2, border_px / 2, -border_px / 2, -border_px / 2)

    if layer.has_base:
        path = geometry.shape_path(base.shape, shape_rect)
        paint.draw_shadow(p, path, fx.shadow, side)
        paint.fill_path(p, path, base.fill, box)
        if base.border.enabled:
            paint.stroke_border(p, path, base.border.color, border_px)

    _draw_overlay(p, layer.overlay, shape_rect, side, opts)
    p.restore()


def render_document(doc: IconDocument, p: QPainter, rect: QRectF,
                    opts: RenderOptions | None = None) -> None:
    """Paint the background, then every visible layer bottom to top."""
    opts = opts or RenderOptions()
    if doc.background is not None:
        paint.fill_rect(p, rect, doc.background)
    for layer in doc.layers:
        render_layer(layer, p, rect, opts)
