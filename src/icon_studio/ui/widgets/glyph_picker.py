"""Searchable glyph grid with a category filter.

Search and category filtering are done by library.glyphs.GlyphCatalog, so the
widget only shows results. Clicking a glyph emits glyphChosen with its character.
"""

from __future__ import annotations

from PySide6.QtCore import QSize, Qt, Signal
from PySide6.QtGui import QFont
from PySide6.QtWidgets import (
    QComboBox,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QVBoxLayout,
    QWidget,
)

from ...library.glyphs import GlyphCatalog, default_catalog

ALL_CATEGORIES: str = "All"
MAX_RESULTS: int = 300
CELL: int = 44


class GlyphPicker(QWidget):
    glyphChosen = Signal(str)

    def __init__(self, catalog: GlyphCatalog | None = None, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._catalog = catalog if catalog is not None else default_catalog()

        self._search = QLineEdit()
        self._search.setPlaceholderText("Search glyphs by name or tag")
        self._search.setClearButtonEnabled(True)
        self._search.textChanged.connect(self._refresh)

        self._category = QComboBox()
        self._category.addItem(ALL_CATEGORIES)
        self._category.addItems(self._catalog.categories())
        self._category.currentTextChanged.connect(self._refresh)

        self._grid = QListWidget()
        self._grid.setViewMode(QListWidget.IconMode)
        self._grid.setResizeMode(QListWidget.Adjust)
        self._grid.setMovement(QListWidget.Static)
        self._grid.setUniformItemSizes(True)
        self._grid.setGridSize(QSize(CELL, CELL))
        self._grid.setIconSize(QSize(CELL - 14, CELL - 14))
        self._grid.setSpacing(2)
        self._grid.setMinimumHeight(180)
        self._grid.itemClicked.connect(self._on_clicked)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(6)
        layout.addWidget(self._search)
        layout.addWidget(self._category)
        layout.addWidget(self._grid, 1)

        self._refresh()

    def set_catalog(self, catalog: GlyphCatalog) -> None:
        self._catalog = catalog
        self._category.blockSignals(True)
        self._category.clear()
        self._category.addItem(ALL_CATEGORIES)
        self._category.addItems(catalog.categories())
        self._category.blockSignals(False)
        self._refresh()

    def _refresh(self, *_args) -> None:
        category = self._category.currentText()
        category = None if category in ("", ALL_CATEGORIES) else category
        matches = self._catalog.search(self._search.text(), category, limit=MAX_RESULTS)

        self._grid.clear()
        font = QFont()
        font.setPointSize(18)
        for glyph in matches:
            item = QListWidgetItem(glyph.char)
            item.setFont(font)
            item.setTextAlignment(Qt.AlignCenter)
            item.setToolTip(glyph.label)
            item.setData(Qt.UserRole, glyph.char)
            self._grid.addItem(item)

    def _on_clicked(self, item: QListWidgetItem) -> None:
        char = item.data(Qt.UserRole)
        if isinstance(char, str) and char:
            self.glyphChosen.emit(char)
