"""Base panel: shape, fill (solid or gradient), and canvas settings.

The layer group is disabled when nothing is selected or the layer is locked.
The canvas group always edits the document, so it stays enabled.
"""

from __future__ import annotations

from PySide6.QtWidgets import QCheckBox, QComboBox

from ...config import MAX_CANVAS_SIZE, MIN_CANVAS_SIZE
from ...model.document import IconDocument
from ...model.layer import Layer
from ...model.style import Fill, Gradient, Shape
from ..widgets import ColorButton, GradientEditor
from . import PanelBase, form_group, select_data

CANVAS_CHOICES: tuple[int, ...] = tuple(
    size for size in (16, 32, 48, 64, 128, 256, 512, 1024, 2048)
    if MIN_CANVAS_SIZE <= size <= MAX_CANVAS_SIZE
)
DEFAULT_BACKGROUND = "#FFFFFF"


def _set_shape(layer: Layer, value: str) -> None:
    layer.base.shape = Shape(value)


def _set_solid(layer: Layer, colour: str) -> None:
    layer.base.fill = Fill(color=colour)


def _set_gradient(layer: Layer, gradient: Gradient) -> None:
    layer.base.fill = Fill(color=gradient.stops[0].color, gradient=gradient.copy())


def _set_canvas(doc: IconDocument, size: int) -> None:
    doc.canvas_size = size


def _set_background(doc: IconDocument, colour: str | None) -> None:
    doc.background = Fill(color=colour) if colour else None


class BasePanel(PanelBase):
    title = "Base"

    def _build(self) -> None:
        # Shape and fill
        self._shape = QComboBox()
        for shape in Shape:
            self._shape.addItem(shape.value.title(), shape.value)
        self._shape.currentIndexChanged.connect(self._on_shape)

        self._solid = ColorButton(allow_alpha=True)
        self._solid.colorChanged.connect(self._on_solid)

        self._use_gradient = QCheckBox("Use gradient")
        self._use_gradient.toggled.connect(self._on_gradient_toggled)

        self._gradient = GradientEditor()
        self._gradient.gradientChanged.connect(self._on_gradient)

        self._layer_group = form_group("Shape & fill", [
            ("Shape", self._shape),
            ("Colour", self._solid),
            ("", self._use_gradient),
            ("Gradient", self._gradient),
        ])

        # Canvas and background
        self._canvas = QComboBox()
        for size in CANVAS_CHOICES:
            self._canvas.addItem(f"{size} px", size)
        self._canvas.currentIndexChanged.connect(self._on_canvas)

        self._bg_enabled = QCheckBox("Background fill")
        self._bg_enabled.toggled.connect(self._on_background_toggled)

        self._bg_colour = ColorButton(DEFAULT_BACKGROUND, allow_alpha=True)
        self._bg_colour.colorChanged.connect(self._on_background_colour)

        self._canvas_group = form_group("Canvas", [
            ("Size", self._canvas),
            ("", self._bg_enabled),
            ("Background", self._bg_colour),
        ])

        self._root.addWidget(self._layer_group)
        self._root.addWidget(self._canvas_group)

    # ------------------------------------------------------------ sync --
    def refresh(self) -> None:
        doc = self.doc
        layer = doc.selected_layer
        with self.quiet():
            select_data(self._canvas, doc.canvas_size, add_missing=True)

            bg = doc.background
            self._bg_enabled.setChecked(bg is not None)
            if bg is not None:
                self._bg_colour.set_color(bg.color)
            self._bg_colour.setEnabled(bg is not None)

            editable = layer is not None and not layer.locked
            self._layer_group.setEnabled(editable)
            if layer is None:
                return

            base = layer.base
            filled = base.shape is not Shape.NONE
            select_data(self._shape, base.shape.value)
            self._solid.set_color(base.fill.color)
            self._use_gradient.setChecked(base.fill.is_gradient)
            if base.fill.gradient is not None:
                self._gradient.set_gradient(base.fill.gradient)

            self._use_gradient.setEnabled(filled)
            self._solid.setEnabled(filled and not base.fill.is_gradient)
            self._gradient.setEnabled(filled and base.fill.is_gradient)

    # --------------------------------------------------------- handlers --
    def _on_shape(self, _index: int) -> None:
        if self._busy:
            return
        value = self._shape.currentData()
        self.edit("Change shape", lambda layer: _set_shape(layer, value))

    def _on_solid(self, colour: str) -> None:
        if self._busy:
            return
        self.edit("Change colour", lambda layer: _set_solid(layer, colour),
                  key=self._key("solid"))

    def _on_gradient_toggled(self, checked: bool) -> None:
        if self._busy:
            return
        self._gradient.setEnabled(checked)
        self._solid.setEnabled(not checked)
        if checked:
            gradient = self._gradient.gradient()
            self.edit("Use gradient", lambda layer: _set_gradient(layer, gradient))
        else:
            colour = self._solid.color()
            self.edit("Use solid colour", lambda layer: _set_solid(layer, colour))

    def _on_gradient(self, gradient: Gradient) -> None:
        if self._busy:
            return
        self.edit("Edit gradient", lambda layer: _set_gradient(layer, gradient),
                  key=self._key("gradient"))

    def _on_canvas(self, _index: int) -> None:
        if self._busy:
            return
        size = self._canvas.currentData()
        self.edit_document("Change canvas size", lambda doc: _set_canvas(doc, size))

    def _on_background_toggled(self, checked: bool) -> None:
        if self._busy:
            return
        self._bg_colour.setEnabled(checked)
        colour = self._bg_colour.color() if checked else None
        self.edit_document("Toggle background", lambda doc: _set_background(doc, colour))

    def _on_background_colour(self, colour: str) -> None:
        if self._busy:
            return
        self.edit_document("Change background", lambda doc: _set_background(doc, colour),
                           key="background-colour")
