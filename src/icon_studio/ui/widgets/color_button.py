"""Colour swatch that opens the system colour dialog.

Colours are stored as hex strings: #RRGGBB, or #RRGGBBAA when alpha is allowed.
Checking the alpha channel in the swatch shows a white backing, so translucent
colours look right on a dark theme.
"""

from __future__ import annotations

from PySide6.QtCore import QRectF, Qt, Signal
from PySide6.QtGui import QColor, QPainter, QPen
from PySide6.QtWidgets import QColorDialog, QPushButton, QWidget

from ...core.paint import to_qcolor
from ...model.style import is_valid_color, normalize_color
from ..theme import current_palette

DEFAULT_COLOR: str = "#000000"
SWATCH_SIZE: tuple[int, int] = (56, 26)


def _to_hex(color: QColor, with_alpha: bool) -> str:
    base = f"#{color.red():02X}{color.green():02X}{color.blue():02X}"
    return base + f"{color.alpha():02X}" if with_alpha else base


class ColorButton(QPushButton):
    colorChanged = Signal(str)

    def __init__(self, color: str = DEFAULT_COLOR, *, allow_alpha: bool = False,
                 parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._alpha = allow_alpha
        self._color = normalize_color(color) if is_valid_color(color) else DEFAULT_COLOR
        self.setFixedSize(*SWATCH_SIZE)
        self.setCursor(Qt.PointingHandCursor)
        self.setToolTip("Choose colour")
        self.setText("")
        self.clicked.connect(self._pick)

    def color(self) -> str:
        return self._color

    def set_color(self, value: str, *, emit: bool = False) -> None:
        if not is_valid_color(value):
            raise ValueError(f"Not a hex colour: {value!r}")
        new = normalize_color(value)
        if new == self._color:
            return
        self._color = new
        self.update()
        if emit:
            self.colorChanged.emit(new)

    def _pick(self) -> None:
        options = (QColorDialog.ColorDialogOption.ShowAlphaChannel if self._alpha
                   else QColorDialog.ColorDialogOption(0))
        chosen = QColorDialog.getColor(to_qcolor(self._color), self, "Choose colour", options)
        if chosen.isValid():
            self.set_color(_to_hex(chosen, self._alpha), emit=True)

    def paintEvent(self, _event) -> None:
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing, True)
        if not self.isEnabled():
            painter.setOpacity(0.4)

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        painter.setPen(QPen(current_palette().qcolor("border_strong"), 1))
        painter.setBrush(QColor("#FFFFFF"))
        painter.drawRoundedRect(rect, 7, 7)
        painter.setBrush(to_qcolor(self._color))
        painter.drawRoundedRect(rect, 7, 7)
        painter.end()
