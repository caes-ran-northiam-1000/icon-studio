"""Style panel: border, padding, drop shadow, transform and layer opacity.

Percent sliders show values as percentages, and the model stores them as
fractions of the icon size. Each mutator converts once, here.
"""

from __future__ import annotations

from dataclasses import replace
from functools import partial

from PySide6.QtWidgets import QCheckBox, QWidget

from ...model.layer import Layer
from ...model.style import Padding, clamp
from ..widgets import ColorButton, SliderRow
from . import PanelBase, form_group


def _pct(value: float) -> float:
    return value / 100.0


def _set_border_width(layer: Layer, value: float) -> None:
    layer.base.border = replace(layer.base.border, width=_pct(value))


def _set_border_colour(layer: Layer, colour: str) -> None:
    layer.base.border = replace(layer.base.border, color=colour)


def _set_padding(layer: Layer, value: float) -> None:
    layer.base.padding = Padding(amount=_pct(value))


def _set_shadow_enabled(layer: Layer, on: bool) -> None:
    layer.effects.shadow = replace(layer.effects.shadow, enabled=bool(on))


def _set_shadow_colour(layer: Layer, colour: str) -> None:
    layer.effects.shadow = replace(layer.effects.shadow, color=colour)


def _set_shadow_opacity(layer: Layer, value: float) -> None:
    layer.effects.shadow = replace(layer.effects.shadow, opacity=_pct(value))


def _set_shadow_blur(layer: Layer, value: float) -> None:
    layer.effects.shadow = replace(layer.effects.shadow, blur=_pct(value))


def _set_shadow_x(layer: Layer, value: float) -> None:
    layer.effects.shadow = replace(layer.effects.shadow, offset_x=_pct(value))


def _set_shadow_y(layer: Layer, value: float) -> None:
    layer.effects.shadow = replace(layer.effects.shadow, offset_y=_pct(value))


def _set_rotation(layer: Layer, value: float) -> None:
    layer.effects.transform = replace(layer.effects.transform, rotation=value)


def _set_scale(layer: Layer, value: float) -> None:
    layer.effects.transform = replace(layer.effects.transform, scale=_pct(value))


def _set_move_x(layer: Layer, value: float) -> None:
    layer.effects.transform = replace(layer.effects.transform, offset_x=_pct(value))


def _set_move_y(layer: Layer, value: float) -> None:
    layer.effects.transform = replace(layer.effects.transform, offset_y=_pct(value))


def _set_opacity(layer: Layer, value: float) -> None:
    layer.opacity = clamp(_pct(value), 0.0, 1.0)


class StylePanel(PanelBase):
    title = "Style"

    def _build(self) -> None:
        # Border and padding
        self._border_width = SliderRow("Border", 0, 25, 0, decimals=1, suffix="%")
        self._border_colour = ColorButton(allow_alpha=True)
        self._padding = SliderRow("Padding", 0, 45, 8, suffix="%")

        self._bind_slider(self._border_width, "Border width", "border-width", _set_border_width)
        self._border_colour.colorChanged.connect(
            partial(self._on_value, "Border colour", "border-colour", _set_border_colour))
        self._padding.valueChanged.connect(
            partial(self._on_value, "Padding", "padding", _set_padding))

        # Shadow
        self._shadow_on = QCheckBox("Drop shadow")
        self._shadow_on.toggled.connect(
            partial(self._on_value, "Toggle shadow", None, _set_shadow_enabled))
        self._shadow_colour = ColorButton("#000000", allow_alpha=True)
        self._shadow_colour.colorChanged.connect(
            partial(self._on_value, "Shadow colour", "shadow-colour", _set_shadow_colour))
        self._shadow_blur = SliderRow("Blur", 0, 50, 6, suffix="%")
        self._shadow_opacity = SliderRow("Opacity", 0, 100, 35, suffix="%")
        self._shadow_x = SliderRow("Offset X", -50, 50, 0, suffix="%")
        self._shadow_y = SliderRow("Offset Y", -50, 50, 4, suffix="%")

        self._bind_slider(self._shadow_blur, "Shadow blur", "shadow-blur", _set_shadow_blur)
        self._bind_slider(self._shadow_opacity, "Shadow opacity", "shadow-opacity",
                          _set_shadow_opacity)
        self._bind_slider(self._shadow_x, "Shadow X", "shadow-x", _set_shadow_x)
        self._bind_slider(self._shadow_y, "Shadow Y", "shadow-y", _set_shadow_y)

        # Transform and opacity
        self._rotation = SliderRow("Rotation", -180, 180, 0, suffix="°")
        self._scale = SliderRow("Scale", 10, 200, 100, suffix="%")
        self._move_x = SliderRow("Move X", -50, 50, 0, suffix="%")
        self._move_y = SliderRow("Move Y", -50, 50, 0, suffix="%")
        self._opacity = SliderRow("Opacity", 0, 100, 100, suffix="%")

        self._bind_slider(self._rotation, "Rotation", "rotation", _set_rotation)
        self._bind_slider(self._scale, "Scale", "scale", _set_scale)
        self._bind_slider(self._move_x, "Move X", "move-x", _set_move_x)
        self._bind_slider(self._move_y, "Move Y", "move-y", _set_move_y)
        self._bind_slider(self._opacity, "Layer opacity", "opacity", _set_opacity)

        self._border_group = form_group("Border & padding", [
            ("", self._border_width),
            ("Colour", self._border_colour),
            ("", self._padding),
        ])
        self._shadow_group = form_group("Shadow", [
            ("", self._shadow_on),
            ("Colour", self._shadow_colour),
            ("", self._shadow_blur),
            ("", self._shadow_opacity),
            ("", self._shadow_x),
            ("", self._shadow_y),
        ])
        self._transform_group = form_group("Transform", [
            ("", self._rotation),
            ("", self._scale),
            ("", self._move_x),
            ("", self._move_y),
            ("", self._opacity),
        ])

        self._root.addWidget(self._border_group)
        self._root.addWidget(self._shadow_group)
        self._root.addWidget(self._transform_group)

        self._layer_controls: list[QWidget] = [
            self._border_group, self._transform_group, self._shadow_on,
        ]
        self._shadow_controls: list[QWidget] = [
            self._shadow_colour, self._shadow_blur, self._shadow_opacity,
            self._shadow_x, self._shadow_y,
        ]

    def _bind_slider(self, row: SliderRow, label: str, key: str, mutate) -> None:
        row.valueChanged.connect(partial(self._on_value, label, key, mutate))

    # ------------------------------------------------------------ sync --
    def refresh(self) -> None:
        layer = self.doc.selected_layer
        editable = layer is not None and not layer.locked
        shadow_on = layer is not None and layer.effects.shadow.enabled

        with self.quiet():
            for widget in self._layer_controls:
                widget.setEnabled(editable)
            for widget in self._shadow_controls:
                widget.setEnabled(editable and shadow_on)
            if layer is None:
                return

            border = layer.base.border
            self._border_width.set_value(border.width * 100)
            self._border_colour.set_color(border.color)
            self._padding.set_value(layer.base.padding.amount * 100)

            shadow = layer.effects.shadow
            self._shadow_on.setChecked(shadow.enabled)
            self._shadow_colour.set_color(shadow.color)
            self._shadow_blur.set_value(shadow.blur * 100)
            self._shadow_opacity.set_value(shadow.opacity * 100)
            self._shadow_x.set_value(shadow.offset_x * 100)
            self._shadow_y.set_value(shadow.offset_y * 100)

            transform = layer.effects.transform
            self._rotation.set_value(transform.rotation)
            self._scale.set_value(transform.scale * 100)
            self._move_x.set_value(transform.offset_x * 100)
            self._move_y.set_value(transform.offset_y * 100)

            self._opacity.set_value(layer.opacity * 100)
