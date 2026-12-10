from __future__ import annotations

import pytest
from PySide6.QtCore import QRectF

from icon_studio.core.geometry import shape_path, symbol_path
from icon_studio.model.overlay import Symbol
from icon_studio.model.style import Shape

RECT = QRectF(0, 0, 100, 100)


@pytest.mark.parametrize("shape", [s for s in Shape if s is not Shape.NONE])
def test_every_shape_produces_a_closed_non_empty_path(qapp, shape):
    path = shape_path(shape, RECT)
    assert not path.isEmpty()
    bounds = path.boundingRect()
    assert bounds.width() > 0 and bounds.height() > 0


def test_none_shape_is_empty(qapp):
    assert shape_path(Shape.NONE, RECT).isEmpty()


@pytest.mark.parametrize("shape", [s for s in Shape if s is not Shape.NONE])
def test_shapes_stay_inside_rect(qapp, shape):
    bounds = shape_path(shape, RECT).boundingRect()
    assert bounds.left() >= -0.5
    assert bounds.top() >= -0.5
    assert bounds.right() <= 100.5
    assert bounds.bottom() <= 100.5


def test_circle_is_centred(qapp):
    bounds = shape_path(Shape.CIRCLE, RECT).boundingRect()
    assert bounds.center().x() == pytest.approx(50, abs=0.5)
    assert bounds.center().y() == pytest.approx(50, abs=0.5)


def test_star_has_ten_points(qapp):
    from icon_studio.core.geometry import _star_points

    assert len(_star_points(50, 50, 40, 40)) == 10


@pytest.mark.parametrize("symbol", list(Symbol))
def test_every_symbol_returns_path_and_flag(qapp, symbol):
    path, filled = symbol_path(symbol, RECT)
    assert isinstance(filled, bool)
    assert not path.isEmpty()


def test_dot_is_filled_and_plus_is_stroked(qapp):
    _, dot_filled = symbol_path(Symbol.DOT, RECT)
    _, plus_filled = symbol_path(Symbol.PLUS, RECT)
    assert dot_filled is True
    assert plus_filled is False
