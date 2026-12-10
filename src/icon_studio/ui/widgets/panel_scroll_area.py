"""Scroll area for editor panels.

Controls such as combo boxes and sliders normally consume wheel events even
when the user is trying to scroll the surrounding panel. This widget routes
wheel input to the panel first, while preserving scrolling inside genuinely
nested views (for example the glyph grid). At the edge of a nested view, the
wheel continues scrolling the outer panel.
"""

from __future__ import annotations

from PySide6.QtCore import QEvent, Qt
from PySide6.QtGui import QWheelEvent
from PySide6.QtWidgets import (
    QAbstractScrollArea,
    QComboBox,
    QScrollArea,
    QSizePolicy,
    QWidget,
)


class PanelScrollArea(QScrollArea):
    """A vertically scrollable panel that behaves consistently over controls."""

    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWidgetResizable(True)
        self.setFrameShape(QScrollArea.Shape.NoFrame)
        self.setVerticalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAsNeeded)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setAlignment(Qt.AlignmentFlag.AlignTop | Qt.AlignmentFlag.AlignLeft)

    def setWidget(self, widget: QWidget) -> None:  # noqa: N802 - Qt API name
        """Install the panel and watch its controls for wheel input."""
        widget.setMinimumWidth(0)
        # Keep the panel at its natural content height instead of compressing
        # a long form to the viewport and making its lower controls unreachable.
        widget.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Maximum)
        super().setWidget(widget)
        widget.installEventFilter(self)
        for child in widget.findChildren(QWidget):
            child.installEventFilter(self)

    def eventFilter(self, watched: object, event: QEvent) -> bool:  # noqa: N802 - Qt API name
        if event.type() != QEvent.Type.Wheel or not isinstance(event, QWheelEvent):
            return super().eventFilter(watched, event)

        delta = event.angleDelta().y()
        if not delta:
            delta = event.pixelDelta().y()
        if not delta:
            return False

        if self._combo_popup_is_open(watched):
            return False

        # First let a nested scrollable view (the glyph grid, for example)
        # consume the wheel. If it is already at its edge, scroll this panel.
        nested = self._nested_scroll_area(watched)
        if nested is not None:
            nested_bar = nested.verticalScrollBar()
            nested_value = nested_bar.value()
            nested_target = max(
                nested_bar.minimum(), min(nested_bar.maximum(), nested_value - delta)
            )
            if nested_target != nested_value:
                nested_bar.setValue(nested_target)
                event.accept()
                return True

        outer_bar = self.verticalScrollBar()
        outer_value = outer_bar.value()
        outer_target = max(
            outer_bar.minimum(), min(outer_bar.maximum(), outer_value - delta)
        )
        if outer_target != outer_value:
            outer_bar.setValue(outer_target)
            event.accept()
            return True

        return False

    def _nested_scroll_area(self, watched: object) -> QAbstractScrollArea | None:
        widget = watched if isinstance(watched, QWidget) else None
        while widget is not None and widget is not self.widget():
            if isinstance(widget, QAbstractScrollArea) and widget is not self:
                return widget
            widget = widget.parentWidget()
        return None

    def _combo_popup_is_open(self, watched: object) -> bool:
        """Don't steal wheel events from an actually open combo popup."""
        target = watched if isinstance(watched, QWidget) else None
        while target is not None and target is not self.widget():
            if isinstance(target, QComboBox):
                view = target.view()
                if view.isVisible():
                    return True
            target = target.parentWidget()
        return False
