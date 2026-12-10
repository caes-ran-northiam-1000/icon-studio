"""A path field with Browse, Library and Clear actions.

The library button exposes bundled SVG symbols and assets imported previously.
Selecting one copies it into the writable user asset folder through the same
pathChanged flow as a newly browsed image, so projects do not depend on a
read-only or temporary application bundle path.
"""

from __future__ import annotations

from pathlib import Path

from PySide6.QtCore import Qt, Signal
from PySide6.QtWidgets import (
    QDialog,
    QDialogButtonBox,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QMessageBox,
    QPushButton,
    QToolButton,
    QVBoxLayout,
    QWidget,
)

from ...config import IMAGE_FILE_FILTER
from ...core.svg_tools import resolve_asset
from ...library.assets import AssetRegistry
from ..icons import make_icon
from ..theme import current_palette


class _AssetLibraryDialog(QDialog):
    """Small searchable selector for assets known to the local registry."""

    def __init__(self, assets, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle("Choose from Icon Library")
        self.resize(520, 560)

        self._search = QLineEdit()
        self._search.setPlaceholderText("Search symbols and imported icons…")
        self._list = QListWidget()
        self._list.setAlternatingRowColors(True)

        for asset in assets:
            category = asset.path.parent.name.replace("-", " ").replace("_", " ").title()
            source = asset.source.title()
            item = QListWidgetItem(f"{asset.label}   ·   {category}   ·   {source}")
            item.setData(Qt.ItemDataRole.UserRole, str(asset.path))
            item.setToolTip(str(asset.path))
            self._list.addItem(item)

        self._buttons = QDialogButtonBox(
            QDialogButtonBox.StandardButton.Ok | QDialogButtonBox.StandardButton.Cancel
        )
        self._buttons.accepted.connect(self.accept)
        self._buttons.rejected.connect(self.reject)
        self._list.itemDoubleClicked.connect(lambda _item: self.accept())
        self._search.textChanged.connect(self._filter)

        layout = QVBoxLayout(self)
        layout.addWidget(self._search)
        layout.addWidget(self._list, 1)
        layout.addWidget(self._buttons)
        self._list.setCurrentRow(0)

    def _filter(self, query: str) -> None:
        needle = query.strip().casefold()
        first_visible = None
        for index in range(self._list.count()):
            item = self._list.item(index)
            visible = needle in item.text().casefold()
            item.setHidden(not visible)
            if visible and first_visible is None:
                first_visible = item
        current = self._list.currentItem()
        if first_visible is not None and (current is None or current.isHidden()):
            self._list.setCurrentItem(first_visible)

    def selected_path(self) -> str:
        item = self._list.currentItem()
        return str(item.data(Qt.ItemDataRole.UserRole) or "") if item else ""

    def accept(self) -> None:
        if not self.selected_path():
            return
        super().accept()


class FilePicker(QWidget):
    """Path field, local asset-library picker, external browse and clear."""

    pathChanged = Signal(str)

    def __init__(
        self,
        placeholder: str = "Choose an image file",
        asset_dir: Path | None = None,
        parent: QWidget | None = None,
    ) -> None:
        super().__init__(parent)
        self._asset_dir = asset_dir

        self._edit = QLineEdit()
        self._edit.setReadOnly(True)
        self._edit.setPlaceholderText(placeholder)

        self._library_button = QPushButton("Library…")
        self._library_button.clicked.connect(self._choose_library_asset)

        self._browse_button = QPushButton("Browse…")
        self._browse_button.clicked.connect(self._browse_file)

        self._clear_button = QToolButton()
        self._clear_button.setIcon(make_icon("close", current_palette().muted, 14))
        self._clear_button.setToolTip("Clear")
        self._clear_button.clicked.connect(lambda: self.set_path("", emit=True))

        self._status = QLabel()

        row = QHBoxLayout()
        row.setSpacing(6)
        row.addWidget(self._edit, 1)
        row.addWidget(self._library_button)
        row.addWidget(self._browse_button)
        row.addWidget(self._clear_button)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(4)
        layout.addLayout(row)
        layout.addWidget(self._status)

        self._refresh_status()

    def path(self) -> str:
        return self._edit.text()

    def set_path(self, value: str, *, emit: bool = False) -> None:
        self._edit.setText(value)
        self._refresh_status()
        if emit:
            self.pathChanged.emit(value)

    def _refresh_status(self) -> None:
        palette = current_palette()
        value = self.path()
        if not value:
            text, color = "No file chosen", palette.muted
        elif resolve_asset(value, self._asset_dir) is not None:
            text, color = f"Found: {Path(value).name}", palette.muted
        else:
            text, color = "File not found", palette.danger
        self._status.setText(text)
        self._status.setStyleSheet(f"color: {color}; font-size: 11px;")

    def _start_directory(self) -> str:
        found = resolve_asset(self.path(), self._asset_dir) if self.path() else None
        if found is not None:
            return str(found.parent)
        if self._asset_dir is not None:
            return str(self._asset_dir)
        return str(Path.home())

    def _browse_file(self) -> None:
        chosen, _ = QFileDialog.getOpenFileName(
            self, "Choose image", self._start_directory(), IMAGE_FILE_FILTER
        )
        if chosen:
            self.set_path(chosen, emit=True)

    def _choose_library_asset(self) -> None:
        assets = AssetRegistry().scan()
        if not assets:
            QMessageBox.information(
                self,
                "Icon Library",
                "No local library assets were found. Browse for an SVG or image file instead.",
            )
            return

        dialog = _AssetLibraryDialog(assets, self)
        if dialog.exec() == QDialog.DialogCode.Accepted:
            chosen = dialog.selected_path()
            if chosen:
                self.set_path(chosen, emit=True)
