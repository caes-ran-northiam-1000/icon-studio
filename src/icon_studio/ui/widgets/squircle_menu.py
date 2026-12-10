"""Squircle-shaped popup menu for context menus and option lists.

The outline comes from core.geometry.shape_path, the same code the canvas uses,
so the menu and the icon shapes match. Qt.Popup closes the menu on an outside
click or Escape. Clicking an item hides the menu, runs its callback, then emits
triggered with the item's key.
"""

from __future__ import annotations

from collections.abc import Callable

from PySide6.QtCore import QPoint, QRectF, Qt, Signal
from PySide6.QtGui import QPainter, QPen
from PySide6.QtWidgets import QFrame, QPushButton, QVBoxLayout, QWidget

from ...core.geometry import shape_path
from ...model.style import Shape
from ..theme import current_palette

MARGIN: int = 6
PAD: int = 8
ITEM_HEIGHT: int = 32
DEFAULT_WIDTH: int = 220

ActionCallback = Callable[[], None]


class SquircleMenu(QWidget):
    triggered = Signal(str)
    closed = Signal()

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent, Qt.Popup | Qt.FramelessWindowHint | Qt.NoDropShadowWindowHint)
        self.setAttribute(Qt.WA_TranslucentBackground, True)
        self._items: list[tuple[QWidget, bool]] = []

        self._layout = QVBoxLayout(self)
        inset = MARGIN + PAD
        self._layout.setContentsMargins(inset, inset, inset, inset)
        self._layout.setSpacing(2)
        self.setMinimumWidth(DEFAULT_WIDTH)

    # ----------------------------------------------------------------- building --
    def add_action(self, key: str, text: str, callback: ActionCallback | None = None, *,
                   enabled: bool = True, danger: bool = False) -> QPushButton:
        button = QPushButton(text)
        button.setCursor(Qt.PointingHandCursor)
        button.setEnabled(enabled)
        button.setFixedHeight(ITEM_HEIGHT)
        button.clicked.connect(lambda _checked=False, k=key, cb=callback: self._choose(k, cb))
        self._layout.addWidget(button)
        self._items.append((button, danger))
        self._style_item(button, danger)
        return button

    def add_separator(self) -> None:
        line = QFrame()
        line.setFrameShape(QFrame.HLine)
        line.setFixedHeight(1)
        line.setStyleSheet(f"color: {current_palette().border};")
        self._layout.addWidget(line)
        self._items.append((line, False))

    def clear(self) -> None:
        for widget, _danger in self._items:
            self._layout.removeWidget(widget)
            widget.deleteLater()
        self._items.clear()

    # --------------------------------------------------------------- showing --
    def popup(self, global_pos: QPoint) -> None:
        self.adjustSize()
        self.move(global_pos)
        self.show()
        self.raise_()

    def popup_below(self, anchor: QWidget) -> None:
        self.popup(anchor.mapToGlobal(QPoint(0, anchor.height() + 4)))

    def _choose(self, key: str, callback: ActionCallback | None) -> None:
        self.hide()
        if callback is not None:
            callback()
        self.triggered.emit(key)

    def hideEvent(self, event) -> None:  # noqa: N802 (Qt naming)
        super().hideEvent(event)
        self.closed.emit()

    def sizeHint(self):  # noqa: N802
        hint = super().sizeHint()
        hint.setWidth(max(hint.width(), DEFAULT_WIDTH))
        return hint

    # ----------------------------------------------------------------- theme --
    def refresh_theme(self) -> None:
        """Re-apply colours after the theme changes."""
        for widget, danger in self._items:
            if isinstance(widget, QPushButton):
                self._style_item(widget, danger)
            else:
                widget.setStyleSheet(f"color: {current_palette().border};")
        self.update()

    def _style_item(self, button: QPushButton, danger: bool) -> None:
        palette = current_palette()
        colour = palette.danger if danger else palette.text
        button.setStyleSheet(f"""
            QPushButton {{
                text-align: left; padding: 0 12px;
                border: none; border-radius: 10px;
                background: transparent; color: {colour}; font-size: 13px;
            }}
            QPushButton:hover {{ background: {palette.hover}; }}
            QPushButton:pressed {{ background: {palette.pressed}; }}
            QPushButton:disabled {{ color: {palette.muted}; }}
        """)

    def paintEvent(self, _event) -> None:  # noqa: N802
        palette = current_palette()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing, True)
        rect = QRectF(self.rect()).adjusted(MARGIN, MARGIN, -MARGIN, -MARGIN)
        path = shape_path(Shape.SQUIRCLE, rect)
        painter.setPen(QPen(palette.qcolor("border_strong"), 1))
        painter.setBrush(palette.qcolor("surface"))
        painter.drawPath(path)
        painter.end()
