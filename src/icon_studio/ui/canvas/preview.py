"""Live preview of the open icon: renders the document, handles selection and zoom.

The widget never draws layers itself. It calls core.renderer.render_document(),
the same function the exporter uses, so the preview always matches the files.

View options (checkerboard, grid, safe area, zoom, background) live in Settings
under the view/ keys. The View menu and the Preferences dialog both change them,
and the preview follows through the settings signal.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, Final

from PySide6.QtCore import QPointF, QRectF, QSize, Qt, Signal
from PySide6.QtGui import QColor, QMouseEvent, QPainter, QPen, QWheelEvent
from PySide6.QtWidgets import QWidget

from ...config import DEFAULT_PADDING
from ...core.renderer import RenderOptions, layer_bounds, render_document
from ...library.assets import ASSET_ROOT
from ...model.document import IconDocument
from ...services.settings import Settings
from ..theme import current_palette
from .checkerboard import draw_checkerboard
from .grid_overlay import draw_pixel_grid, draw_safe_area, draw_selection_box

MARGIN: Final = 28
ZOOM_STEP: Final = 1.1
ZOOM_MIN: Final = 0.25
ZOOM_MAX: Final = 4.0

Unsubscribe = Callable[[], None]


class PreviewWidget(QWidget):
    layerPicked = Signal(int)   # document index of the clicked layer, or -1

    def __init__(self, document: IconDocument, settings: Settings,
                 parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._doc = document
        self._settings = settings
        self._options = RenderOptions(asset_dir=ASSET_ROOT)
        self._unsubscribe: Unsubscribe | None = document.subscribe(self._on_document)

        self.setMinimumSize(240, 240)
        settings.changed.connect(self._on_setting)
        self.destroyed.connect(self._detach)

    # ------------------------------------------------------------ document --
    @property
    def document(self) -> IconDocument:
        return self._doc

    def set_document(self, document: IconDocument) -> None:
        if self._unsubscribe is not None:
            self._unsubscribe()
        self._doc = document
        self._unsubscribe = document.subscribe(self._on_document)
        self.update()

    def _on_document(self, _change: object) -> None:
        self.update()

    def _on_setting(self, key: str, _value: object) -> None:
        if key.startswith("view/"):
            self.update()

    def _detach(self, *_args: object) -> None:
        if self._unsubscribe is not None:
            self._unsubscribe()
            self._unsubscribe = None

    # ---------------------------------------------------------------- view --
    def _view(self, key: str) -> Any:
        return self._settings.get(key)

    @property
    def zoom(self) -> float:
        return float(self._view("view/zoom"))

    def set_zoom(self, value: float) -> None:
        self._settings.set("view/zoom", max(ZOOM_MIN, min(ZOOM_MAX, float(value))))

    def fit(self) -> None:
        self.set_zoom(1.0)

    def _canvas_rect(self) -> QRectF:
        frame = QRectF(self.rect())
        side = max(1.0, (min(frame.width(), frame.height()) - 2 * MARGIN) * self.zoom)
        centre = frame.center()
        return QRectF(centre.x() - side / 2, centre.y() - side / 2, side, side)

    # ------------------------------------------------------------- hit test --
    def layer_at(self, point: QPointF) -> int | None:
        """Index of the top visible layer whose area contains point, or None."""
        rect = self._canvas_rect()
        for index in reversed(range(self._doc.layer_count)):
            layer = self._doc.get_layer(index)
            if not layer.visible or layer.is_empty:
                continue
            if layer_bounds(layer, rect).contains(point):
                return index
        return None

    # ----------------------------------------------------------------- input --
    def mousePressEvent(self, event: QMouseEvent) -> None:  # noqa: N802
        if event.button() != Qt.LeftButton:
            super().mousePressEvent(event)
            return
        index = self.layer_at(event.position())
        self._doc.select(index)
        self.layerPicked.emit(-1 if index is None else index)

    def wheelEvent(self, event: QWheelEvent) -> None:  # noqa: N802
        delta = event.angleDelta().y()
        if delta:
            factor = ZOOM_STEP if delta > 0 else 1 / ZOOM_STEP
            self.set_zoom(self.zoom * factor)
        event.accept()

    def sizeHint(self) -> QSize:  # noqa: N802
        return QSize(420, 420)

    # ---------------------------------------------------------------- paint --
    def paintEvent(self, _event: object) -> None:  # noqa: N802
        palette = current_palette()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing, True)
        painter.setRenderHint(QPainter.SmoothPixmapTransform, True)
        painter.fillRect(self.rect(), QColor(str(self._view("view/preview_background"))))

        rect = self._canvas_rect()
        if self._view("view/checkerboard"):
            draw_checkerboard(painter, rect, cell=max(4, int(rect.width() / 32)))

        render_document(self._doc, painter, rect, self._options)

        if self._view("view/grid"):
            draw_pixel_grid(painter, rect, self._doc.canvas_size)
        if self._view("view/safe_area"):
            draw_safe_area(painter, rect, DEFAULT_PADDING)

        painter.setPen(QPen(palette.qcolor("border"), 1))
        painter.setBrush(Qt.NoBrush)
        painter.drawRect(rect)

        selected = self._doc.selected_layer
        if selected is not None and not selected.is_empty:
            draw_selection_box(painter, layer_bounds(selected, rect))

        painter.end()
