"""Gradient editor: a live preview bar, an angle slider, and one row per colour stop.

The editor always shows at least two stops, because a gradient needs them. It
emits gradientChanged with a model Gradient, so the preview and the document
both use the same object type.
"""

from __future__ import annotations

from PySide6.QtCore import QRectF, Qt, Signal
from PySide6.QtGui import QColor, QPainter, QPainterPath, QPen
from PySide6.QtWidgets import (
    QDoubleSpinBox,
    QHBoxLayout,
    QPushButton,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from ...core.paint import make_brush
from ...model.style import Fill, Gradient, GradientStop
from ..icons import make_icon
from ..theme import current_palette
from .color_button import ColorButton
from .slider_row import SliderRow

MAX_STOPS: int = 8
MIN_STOPS: int = 2
DEFAULT_START: str = "#5B8DEF"
DEFAULT_END: str = "#4338CA"


class GradientBar(QWidget):
    """Read-only preview of a gradient, drawn as a rounded bar."""

    def __init__(self, gradient: Gradient | None = None, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._gradient = gradient
        self.setMinimumHeight(28)

    def set_gradient(self, gradient: Gradient | None) -> None:
        self._gradient = gradient
        self.update()

    def paintEvent(self, _event) -> None:
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing, True)
        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        path = QPainterPath()
        path.addRoundedRect(rect, 8, 8)

        if self._gradient is None or len(self._gradient.stops) < 2:
            painter.fillPath(path, QColor("#CBD5E1"))
        else:
            fill = Fill(color=self._gradient.stops[0].color, gradient=self._gradient)
            painter.fillPath(path, make_brush(fill, rect))

        painter.setPen(QPen(current_palette().qcolor("border_strong"), 1))
        painter.setBrush(Qt.NoBrush)
        painter.drawPath(path)
        painter.end()


class StopRow(QWidget):
    """One colour stop: position in percent, colour, and a remove button."""

    changed = Signal()
    removed = Signal(object)

    def __init__(self, percent: float, color: str, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._position = QDoubleSpinBox()
        self._position.setRange(0.0, 100.0)
        self._position.setDecimals(0)
        self._position.setSuffix("%")
        self._position.setValue(percent)
        self._position.setFixedWidth(84)

        self._color = ColorButton(color, allow_alpha=True)

        remove = QToolButton()
        remove.setIcon(make_icon("close", current_palette().muted, 14))
        remove.setToolTip("Remove stop")
        remove.clicked.connect(lambda: self.removed.emit(self))

        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)
        layout.addWidget(self._position)
        layout.addWidget(self._color)
        layout.addStretch(1)
        layout.addWidget(remove)

        self._position.valueChanged.connect(lambda _value: self.changed.emit())
        self._color.colorChanged.connect(lambda _value: self.changed.emit())

    def position(self) -> float:
        return self._position.value()

    def color(self) -> str:
        return self._color.color()


class GradientEditor(QWidget):
    gradientChanged = Signal(object)   # emits a model Gradient

    def __init__(self, gradient: Gradient | None = None, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._rows: list[StopRow] = []

        self._preview = GradientBar()
        self._angle = SliderRow("Angle", 0, 360, 45, decimals=0, suffix="°")

        self._stops_layout = QVBoxLayout()
        self._stops_layout.setSpacing(6)

        add_button = QPushButton("Add stop")
        add_button.clicked.connect(self._add_stop)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)
        layout.addWidget(self._preview)
        layout.addWidget(self._angle)
        layout.addLayout(self._stops_layout)
        layout.addWidget(add_button, 0, Qt.AlignLeft)

        self._angle.valueChanged.connect(lambda _value: self._emit())
        self.set_gradient(gradient or Gradient.linear(DEFAULT_START, DEFAULT_END))

    # ------------------------------------------------------------------ data --
    def gradient(self) -> Gradient:
        stops = [GradientStop(row.position() / 100.0, row.color()) for row in self._rows]
        return Gradient(stops=stops, angle=self._angle.value())

    def set_gradient(self, gradient: Gradient, *, emit: bool = False) -> None:
        self._clear_rows()
        for stop in gradient.stops:
            self._append_row(stop.position * 100.0, stop.color)
        self._angle.set_value(gradient.angle)
        self._preview.set_gradient(self.gradient())
        if emit:
            self.gradientChanged.emit(self.gradient())

    # ----------------------------------------------------------- row handling --
    def _append_row(self, percent: float, color: str) -> None:
        row = StopRow(percent, color, self)
        row.changed.connect(self._emit)
        row.removed.connect(self._remove_row)
        self._rows.append(row)
        self._stops_layout.addWidget(row)

    def _clear_rows(self) -> None:
        for row in self._rows:
            self._stops_layout.removeWidget(row)
            row.deleteLater()
        self._rows.clear()

    def _remove_row(self, row: StopRow) -> None:
        if len(self._rows) <= MIN_STOPS or row not in self._rows:
            return
        self._rows.remove(row)
        self._stops_layout.removeWidget(row)
        row.deleteLater()
        self._emit()

    def _add_stop(self) -> None:
        if len(self._rows) >= MAX_STOPS:
            return
        ordered = sorted(self._rows, key=lambda r: r.position())
        before, after = ordered[-2], ordered[-1]
        middle = (before.position() + after.position()) / 2.0
        self._append_row(middle, after.color())
        self._emit()

    def _emit(self, *_args) -> None:
        gradient = self.gradient()
        self._preview.set_gradient(gradient)
        self.gradientChanged.emit(gradient)
