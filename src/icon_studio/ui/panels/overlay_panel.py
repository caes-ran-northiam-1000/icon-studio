"""Overlay panel: text, glyph, symbol or image drawn on top of a layer.

Only the controls that apply to the chosen overlay type are enabled. Image
files are copied into the user asset folder on import, so projects keep
working when the original file moves. Glyph picks fill the glyph field, and
the field is what gets saved.
"""

from __future__ import annotations

from dataclasses import replace
from functools import partial

from PySide6.QtGui import QFont
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QFontComboBox,
    QGroupBox,
    QLabel,
    QLineEdit,
    QVBoxLayout,
)

from ...library.assets import ASSET_ROOT, AssetError, AssetRegistry
from ...library.symbols import vector_symbols
from ...model.layer import Layer
from ...model.overlay import MAX_TEXT_LENGTH, OverlayKind
from ..widgets import ColorButton, FilePicker, GlyphPicker, SliderRow
from . import PanelBase, form_group, select_data


def _ov(layer: Layer, **changes: object) -> None:
    layer.overlay = replace(layer.overlay, **changes)


def _set_kind(layer: Layer, value: str) -> None:
    _ov(layer, kind=value)


def _set_text(layer: Layer, value: str) -> None:
    _ov(layer, text=value)


def _set_glyph(layer: Layer, value: str) -> None:
    _ov(layer, glyph=value)


def _set_symbol(layer: Layer, value: str) -> None:
    _ov(layer, symbol=value)


def _set_file(layer: Layer, value: str) -> None:
    _ov(layer, file_path=value)


def _set_font_family(layer: Layer, value: str) -> None:
    _ov(layer, font_family=value)


def _set_bold(layer: Layer, value: bool) -> None:
    _ov(layer, bold=bool(value))


def _set_colour(layer: Layer, value: str) -> None:
    _ov(layer, color=value)


def _set_size(layer: Layer, value: float) -> None:
    _ov(layer, scale=value / 100.0)


def _set_move_x(layer: Layer, value: float) -> None:
    _ov(layer, offset_x=value / 100.0)


def _set_move_y(layer: Layer, value: float) -> None:
    _ov(layer, offset_y=value / 100.0)


def _set_opacity(layer: Layer, value: float) -> None:
    _ov(layer, opacity=value / 100.0)


class OverlayPanel(PanelBase):
    title = "Overlay"

    def _build(self) -> None:
        self._assets = AssetRegistry()

        self._kind = QComboBox()
        for kind in OverlayKind:
            self._kind.addItem(kind.value.title(), kind.value)
        self._kind.currentIndexChanged.connect(self._on_kind)

        self._text = QLineEdit()
        self._text.setMaxLength(MAX_TEXT_LENGTH)
        self._text.setPlaceholderText("Up to 3 characters")
        self._text.textChanged.connect(partial(self._on_value, "Overlay text", "overlay-text",
                                               _set_text))

        self._glyph = QLineEdit()
        self._glyph.setMaxLength(2)
        self._glyph.setPlaceholderText("Pick below or type one")
        self._glyph.textChanged.connect(partial(self._on_value, "Overlay glyph",
                                                "overlay-glyph", _set_glyph))

        self._symbol = QComboBox()
        for info in vector_symbols():
            self._symbol.addItem(info.label, info.symbol.value)
        self._symbol.currentIndexChanged.connect(self._on_symbol)

        self._image = FilePicker("Choose an SVG, PNG or ICO file", asset_dir=ASSET_ROOT)
        self._image.setToolTip(
            "Choose a file from disk or select a bundled symbol from the local library."
        )
        self._image.pathChanged.connect(self._on_image)

        self._font = QFontComboBox()
        self._font.currentFontChanged.connect(self._on_font)
        self._default_font = QCheckBox("Use default font")
        self._default_font.toggled.connect(self._on_default_font)

        self._bold = QCheckBox("Bold")
        self._bold.toggled.connect(partial(self._on_value, "Bold", None, _set_bold))

        self._colour = ColorButton("#FFFFFF", allow_alpha=True)
        self._colour.colorChanged.connect(partial(self._on_value, "Overlay colour",
                                                  "overlay-colour", _set_colour))
        self._size = SliderRow("Size", 5, 100, 50, suffix="%")
        self._size.valueChanged.connect(partial(self._on_value, "Overlay size",
                                                "overlay-size", _set_size))
        self._move_x = SliderRow("Move X", -50, 50, 0, suffix="%")
        self._move_x.valueChanged.connect(partial(self._on_value, "Overlay X",
                                                  "overlay-x", _set_move_x))
        self._move_y = SliderRow("Move Y", -50, 50, 0, suffix="%")
        self._move_y.valueChanged.connect(partial(self._on_value, "Overlay Y",
                                                  "overlay-y", _set_move_y))
        self._opacity = SliderRow("Opacity", 0, 100, 100, suffix="%")
        self._opacity.valueChanged.connect(partial(self._on_value, "Overlay opacity",
                                                   "overlay-opacity", _set_opacity))

        self._glyph_picker = GlyphPicker()
        self._glyph_picker.glyphChosen.connect(self._glyph.setText)

        self._content_group = form_group("Content", [
            ("Type", self._kind),
            ("Text", self._text),
            ("Glyph", self._glyph),
            ("Symbol", self._symbol),
            ("Image", self._image),
            ("Font", self._font),
            ("", self._default_font),
            ("", self._bold),
        ])
        self._appearance_group = form_group("Appearance", [
            ("", self._colour),
            ("", self._size),
            ("", self._move_x),
            ("", self._move_y),
            ("", self._opacity),
        ])

        glyph_box = QGroupBox("Glyph library")
        QVBoxLayout(glyph_box).addWidget(self._glyph_picker)
        self._glyph_box = glyph_box

        self._notice = QLabel()
        self._notice.setWordWrap(True)

        self._root.addWidget(self._content_group)
        self._root.addWidget(self._glyph_box)
        self._root.addWidget(self._appearance_group)
        self._root.addWidget(self._notice)

    # ------------------------------------------------------------ sync --
    def refresh(self) -> None:
        layer = self.doc.selected_layer
        with self.quiet():
            editable = layer is not None and not layer.locked
            self._content_group.setEnabled(editable)
            self._glyph_box.setEnabled(editable)
            if layer is None:
                self._appearance_group.setEnabled(False)
                return

            ov = layer.overlay
            select_data(self._kind, ov.kind.value)
            self._text.setText(ov.text)
            self._glyph.setText(ov.glyph)
            select_data(self._symbol, ov.symbol.value)
            self._image.set_path(ov.file_path)
            self._default_font.setChecked(not ov.font_family)
            if ov.font_family:
                self._font.setCurrentFont(QFont(ov.font_family))
            self._bold.setChecked(ov.bold)
            self._colour.set_color(ov.color)
            self._size.set_value(ov.scale * 100)
            self._move_x.set_value(ov.offset_x * 100)
            self._move_y.set_value(ov.offset_y * 100)
            self._opacity.set_value(ov.opacity * 100)
            self._update_kind_rows(ov.kind)

    def _update_kind_rows(self, kind: OverlayKind) -> None:
        layer = self.doc.selected_layer
        editable = layer is not None and not layer.locked
        self._appearance_group.setEnabled(editable and kind is not OverlayKind.NONE)
        text_like = kind in (OverlayKind.TEXT, OverlayKind.GLYPH)
        self._text.setEnabled(kind is OverlayKind.TEXT)
        self._glyph.setEnabled(kind is OverlayKind.GLYPH)
        self._glyph_picker.setEnabled(kind is OverlayKind.GLYPH)
        self._symbol.setEnabled(kind is OverlayKind.SYMBOL)
        self._image.setEnabled(kind is OverlayKind.FILE)
        self._default_font.setEnabled(text_like)
        self._font.setEnabled(text_like and not self._default_font.isChecked())
        self._bold.setEnabled(text_like)

    def _current_file(self) -> str:
        layer = self.doc.selected_layer
        return layer.overlay.file_path if layer is not None else ""

    # --------------------------------------------------------- handlers --
    def _on_kind(self, _index: int) -> None:
        if self._busy:
            return
        value = self._kind.currentData()
        self._on_value("Overlay type", None, _set_kind, value)
        # PanelBase intentionally suppresses document notifications while an
        # edit is being committed. Refresh the dependent controls explicitly;
        # otherwise fields stay disabled in the previous overlay mode.
        try:
            kind = OverlayKind(value)
        except ValueError:
            kind = OverlayKind.NONE
        self._update_kind_rows(kind)

    def _on_symbol(self, _index: int) -> None:
        if self._busy:
            return
        self._on_value("Overlay symbol", None, _set_symbol, self._symbol.currentData())

    def _on_default_font(self, checked: bool) -> None:
        self._font.setEnabled(not checked)
        if self._busy:
            return
        family = "" if checked else self._font.currentFont().family()
        self._on_value("Font", None, _set_font_family, family)

    def _on_font(self, font: QFont) -> None:
        if self._busy or self._default_font.isChecked():
            return
        self._on_value("Font", None, _set_font_family, font.family())

    def _on_image(self, path: str) -> None:
        if self._busy:
            return
        if not path:
            self._notice.setText("")
            self._on_value("Clear image", None, _set_file, "")
            return
        try:
            info = self._assets.import_user_file(path)
        except AssetError as exc:
            self._notice.setText(str(exc))
            with self.quiet():
                self._image.set_path(self._current_file())
            return
        self._notice.setText(f"Imported {info.label}.")
        self._on_value("Set image", None, _set_file, info.stored_value)
