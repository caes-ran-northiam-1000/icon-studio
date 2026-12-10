"""Preferences dialog: edits the user-facing settings from services/settings.py.

Every value is checked with the schema before anything is written, so a bad
entry can't leave the settings half-saved. Restore defaults asks first.
"""

from __future__ import annotations

from typing import Final

from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QLabel,
    QMessageBox,
    QPushButton,
    QSpinBox,
    QVBoxLayout,
    QFormLayout,
    QWidget,
)

from ...services.settings import AUTOSAVE_MINUTES_MAX, AUTOSAVE_MINUTES_MIN, THEMES, Settings
from ..widgets import ColorButton

THEME_LABELS: Final = {"system": "Follow system", "light": "Light", "dark": "Dark"}


def _select(combo: QComboBox, value: object) -> None:
    index = combo.findData(value)
    if index >= 0:
        combo.setCurrentIndex(index)


class PreferencesDialog(QDialog):
    def __init__(self, settings: Settings, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._settings = settings
        self.setWindowTitle("Preferences")
        self.setMinimumWidth(460)

        self._theme = QComboBox()
        for name in THEMES:
            self._theme.addItem(THEME_LABELS[name], name)

        self._undo_limit = QSpinBox()
        self._undo_limit.setRange(10, 1000)
        self._undo_limit.setToolTip("Takes effect the next time Icon Studio starts.")

        self._autosave = QCheckBox("Keep recovery copies while editing")
        self._autosave_minutes = QSpinBox()
        self._autosave_minutes.setRange(AUTOSAVE_MINUTES_MIN, AUTOSAVE_MINUTES_MAX)
        self._autosave_minutes.setSuffix(" min")
        self._autosave.toggled.connect(self._autosave_minutes.setEnabled)
        self._restore = QCheckBox("Offer to recover unsaved work at startup")

        self._checkerboard = QCheckBox("Show transparency checkerboard")
        self._grid = QCheckBox("Show pixel grid")
        self._safe = QCheckBox("Show padding guide")
        self._preview_bg = ColorButton("#F1F5F9")

        self._opaque = QCheckBox("Solid background on export (no transparency)")
        self._export_bg = ColorButton("#FFFFFF")
        self._opaque.toggled.connect(self._export_bg.setEnabled)

        self._error = QLabel()
        self._error.setWordWrap(True)
        self._error.setStyleSheet("color: #DC2626;")

        form = QFormLayout()
        form.addRow("Theme", self._theme)
        form.addRow("Undo steps", self._undo_limit)
        form.addRow("", self._autosave)
        form.addRow("Save every", self._autosave_minutes)
        form.addRow("", self._restore)
        form.addRow("", self._checkerboard)
        form.addRow("", self._grid)
        form.addRow("", self._safe)
        form.addRow("Preview background", self._preview_bg)
        form.addRow("", self._opaque)
        form.addRow("Export background", self._export_bg)

        restore = QPushButton("Restore defaults")
        restore.clicked.connect(self._restore_defaults)
        buttons = QDialogButtonBox(
            QDialogButtonBox.StandardButton.Save | QDialogButtonBox.StandardButton.Cancel
        )
        buttons.addButton(restore, QDialogButtonBox.ButtonRole.ResetRole)
        buttons.accepted.connect(self._save)
        buttons.rejected.connect(self.reject)

        layout = QVBoxLayout(self)
        layout.addLayout(form)
        layout.addWidget(self._error)
        layout.addWidget(buttons)

        self._load()

    # ----------------------------------------------------------------- data --
    def _load(self) -> None:
        s = self._settings
        _select(self._theme, s.get("general/theme"))
        self._undo_limit.setValue(int(s.get("general/undo_limit")))
        self._autosave.setChecked(bool(s.get("general/autosave")))
        self._autosave_minutes.setValue(int(s.get("general/autosave_minutes")))
        self._autosave_minutes.setEnabled(self._autosave.isChecked())
        self._restore.setChecked(bool(s.get("general/restore_on_start")))
        self._checkerboard.setChecked(bool(s.get("view/checkerboard")))
        self._grid.setChecked(bool(s.get("view/grid")))
        self._safe.setChecked(bool(s.get("view/safe_area")))
        self._preview_bg.set_color(str(s.get("view/preview_background")))
        self._opaque.setChecked(bool(s.get("export/opaque_background")))
        self._export_bg.set_color(str(s.get("export/background_color")))
        self._export_bg.setEnabled(self._opaque.isChecked())
        self._error.setText("")

    def _pending(self) -> list[tuple[str, object]]:
        return [
            ("general/theme", self._theme.currentData()),
            ("general/undo_limit", self._undo_limit.value()),
            ("general/autosave", self._autosave.isChecked()),
            ("general/autosave_minutes", self._autosave_minutes.value()),
            ("general/restore_on_start", self._restore.isChecked()),
            ("view/checkerboard", self._checkerboard.isChecked()),
            ("view/grid", self._grid.isChecked()),
            ("view/safe_area", self._safe.isChecked()),
            ("view/preview_background", self._preview_bg.color()),
            ("export/opaque_background", self._opaque.isChecked()),
            ("export/background_color", self._export_bg.color()),
        ]

    def _save(self) -> None:
        pending = self._pending()
        try:
            for key, value in pending:
                self._settings.spec(key).coerce(value)   # validate everything first
        except ValueError as exc:
            self._error.setText(str(exc))
            return
        for key, value in pending:
            self._settings.set(key, value)
        self.accept()

    def _restore_defaults(self) -> None:
        answer = QMessageBox.question(
            self, "Restore defaults", "Reset all preferences to their defaults?"
        )
        if answer == QMessageBox.StandardButton.Yes:
            self._settings.reset_all()
            self._load()
