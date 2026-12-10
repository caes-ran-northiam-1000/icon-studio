"""Snapshot tests: render known documents and compare with reference PNGs.

The first run writes the reference images into tests/fixtures/snapshots/.
After an intentional visual change, run:  pytest --update-snapshots
"""

from __future__ import annotations

import pytest
from PySide6.QtCore import QRectF, Qt
from PySide6.QtGui import QColor, QImage, QPainter

from icon_studio.core.renderer import render_document
from icon_studio.model.document import IconDocument
from icon_studio.model.layer import Layer
from icon_studio.model.overlay import Overlay, OverlayKind, Symbol
from icon_studio.model.style import Fill, Shape

SIZE = 128
TOLERANCE = 2  # per-channel difference allowed, to absorb anti-aliasing noise


def _render(doc: IconDocument) -> QImage:
    image = QImage(SIZE, SIZE, QImage.Format_ARGB32_Premultiplied)
    image.fill(Qt.transparent)
    painter = QPainter(image)
    painter.setRenderHint(QPainter.Antialiasing, True)
    render_document(doc, painter, QRectF(0, 0, SIZE, SIZE))
    painter.end()
    return image


def _max_channel_difference(actual: QImage, expected: QImage) -> int:
    """Compare pixel colours independently of QImage's storage format.

    Renderer output is ARGB32_Premultiplied, while PNGs are commonly loaded as
    a non-premultiplied format. Reading raw QRgb values from those two formats
    can report large differences around antialiased transparent edges even
    when the visible colours are identical. Normalize both images first.
    """
    actual_argb = actual.convertToFormat(QImage.Format_ARGB32)
    expected_argb = expected.convertToFormat(QImage.Format_ARGB32)
    if actual_argb.isNull() or expected_argb.isNull():
        raise AssertionError("could not normalize snapshot images to ARGB32")
    if actual_argb.size() != expected_argb.size():
        raise AssertionError("snapshot image sizes differ")

    worst = 0
    for y in range(actual_argb.height()):
        for x in range(actual_argb.width()):
            a = QColor(actual_argb.pixel(x, y))
            b = QColor(expected_argb.pixel(x, y))
            diff = max(
                abs(a.red() - b.red()),
                abs(a.green() - b.green()),
                abs(a.blue() - b.blue()),
                abs(a.alpha() - b.alpha()),
            )
            if diff > worst:
                worst = diff
    return worst


def test_snapshot_comparison_normalizes_premultiplied_pixels():
    """The same translucent pixel compares equally across QImage formats."""
    actual = QImage(2, 2, QImage.Format_ARGB32_Premultiplied)
    actual.fill(Qt.transparent)
    actual.setPixelColor(0, 0, QColor(235, 80, 30, 96))
    actual.setPixelColor(1, 0, QColor(20, 160, 220, 180))

    expected = actual.convertToFormat(QImage.Format_ARGB32)
    assert _max_channel_difference(actual, expected) <= 1


def _compare(image: QImage, name: str, snapshot_dir, update: bool) -> None:
    reference = snapshot_dir / f"{name}.png"
    if update or not reference.exists():
        if not image.save(str(reference), "PNG"):
            raise AssertionError(f"could not write reference snapshot {reference}")
        if not update:
            pytest.skip(f"created reference {reference.name}; run again to compare")
        return

    expected = QImage(str(reference))
    assert not expected.isNull(), f"could not read reference snapshot {reference}"
    assert expected.size() == image.size(), "canvas size changed"
    worst = _max_channel_difference(image, expected)
    assert worst <= TOLERANCE, f"rendering drifted from {reference.name} (max diff {worst})"


def test_blank_document_renders_transparent(qapp):
    image = _render(IconDocument(canvas_size=SIZE))
    assert image.pixelColor(0, 0).alpha() == 0


def test_background_fills_canvas(qapp):
    doc = IconDocument(canvas_size=SIZE, background=Fill(color="#FFFFFF"))
    image = _render(doc)
    assert image.pixelColor(SIZE // 2, 2).alpha() == 255


def test_hidden_layer_draws_nothing(qapp):
    layer = Layer(name="hidden", visible=False)
    doc = IconDocument(canvas_size=SIZE, layers=[layer])
    assert _render(doc).pixelColor(SIZE // 2, SIZE // 2).alpha() == 0


def test_locked_state_does_not_affect_rendering(qapp):
    visible = IconDocument(canvas_size=SIZE, layers=[Layer(name="a")])
    locked = IconDocument(canvas_size=SIZE, layers=[Layer(name="a", locked=True)])
    assert _render(visible).pixel(SIZE // 2, SIZE // 2) == _render(locked).pixel(SIZE // 2, SIZE // 2)


def test_overlay_only_layer_draws_only_its_overlay(qapp):
    layer = Layer(name="badge")
    layer.base.shape = Shape.NONE
    layer.overlay = Overlay(kind=OverlayKind.SYMBOL, symbol=Symbol.DOT, color="#FF0000")
    image = _render(IconDocument(canvas_size=SIZE, layers=[layer]))
    assert image.pixelColor(SIZE // 2, SIZE // 2).alpha() > 0
    assert image.pixelColor(2, 2).alpha() == 0


def test_layer_order_is_bottom_to_top(qapp):
    bottom = Layer(name="bottom", base=Layer().base)
    bottom.base.fill = Fill(color="#FF0000")
    top = Layer(name="top", base=Layer().base)
    top.base.fill = Fill(color="#0000FF")
    doc = IconDocument(canvas_size=SIZE, layers=[bottom, top])
    centre = _render(doc).pixelColor(SIZE // 2, SIZE // 2)
    assert centre.blue() > centre.red()


def test_snapshot_rounded_gradient_icon(qapp, snapshot_dir, update_snapshots):
    layer = Layer(name="Base")
    layer.base.fill = Fill.linear("#5B8DEF", "#4338CA")
    doc = IconDocument(canvas_size=SIZE, layers=[layer])
    _compare(_render(doc), "rounded_gradient", snapshot_dir, update_snapshots)


def test_snapshot_text_overlay(qapp, snapshot_dir, update_snapshots):
    layer = Layer(name="Letter")
    layer.base.shape = Shape.CIRCLE
    layer.base.fill = Fill(color="#6D28D9")
    layer.overlay = Overlay(kind=OverlayKind.TEXT, text="A", color="#FFFFFF", scale=0.55)
    doc = IconDocument(canvas_size=SIZE, layers=[layer])
    _compare(_render(doc), "text_overlay", snapshot_dir, update_snapshots)
