"""Presets panel: browse and apply presets, and save the current icon as one.

Category and preset dropdowns are dependent: the preset list follows the
category, and a search box overrides both with a flat result list.
"""

from __future__ import annotations

from PySide6.QtWidgets import QComboBox, QLabel, QLineEdit, QPushButton

from ...presets import APPLY_APPEND, APPLY_REPLACE
from ...presets.loader import PresetError
from . import PanelBase, form_group, select_data


class PresetsPanel(PanelBase):
    title = "Presets"

    def _build(self) -> None:
        self._search = QLineEdit()
        self._search.setPlaceholderText("Search presets")
        self._search.setClearButtonEnabled(True)
        self._search.textChanged.connect(self._fill_presets)

        self._category = QComboBox()
        self._category.currentIndexChanged.connect(self._fill_presets)

        self._preset = QComboBox()
        self._preset.currentIndexChanged.connect(self._show_details)

        self._mode = QComboBox()
        self._mode.addItem("Replace layers", APPLY_REPLACE)
        self._mode.addItem("Add on top", APPLY_APPEND)

        self._details = QLabel()
        self._details.setWordWrap(True)

        self._apply_button = QPushButton("Apply preset")
        self._apply_button.clicked.connect(self._apply)

        self._name = QLineEdit()
        self._name.setPlaceholderText("Name for this preset")

        self._save_button = QPushButton("Save current icon as preset")
        self._save_button.clicked.connect(self._save)

        self._status = QLabel()
        self._status.setWordWrap(True)

        self._root.addWidget(form_group("Browse", [
            ("Search", self._search),
            ("Category", self._category),
            ("Preset", self._preset),
            ("Apply", self._mode),
        ]))
        self._root.addWidget(self._details)
        self._root.addWidget(self._apply_button)
        self._root.addWidget(form_group("Save", [("Name", self._name)]))
        self._root.addWidget(self._save_button)
        self._root.addWidget(self._status)

        unsubscribe = self.ctx.presets.subscribe(self._reload_categories)
        self.destroyed.connect(lambda *_: unsubscribe())
        self._reload_categories()

    # ------------------------------------------------------------ lists --
    def _reload_categories(self) -> None:
        current = self._category.currentData()
        self._category.blockSignals(True)
        self._category.clear()
        for title in self.ctx.presets.categories():
            self._category.addItem(title, title)
        select_data(self._category, current)
        self._category.blockSignals(False)
        self._fill_presets()

    def _fill_presets(self, *_args: object) -> None:
        query = self._search.text().strip()
        if query:
            presets = self.ctx.presets.search(query)
        else:
            category = self._category.currentData()
            presets = self.ctx.presets.presets(category) if category else []

        previous = self._preset.currentData()
        self._preset.blockSignals(True)
        self._preset.clear()
        for preset in presets:
            self._preset.addItem(preset.name, preset.id)
        select_data(self._preset, previous)
        self._preset.blockSignals(False)
        self._show_details()

    def _selected(self):
        preset_id = self._preset.currentData()
        return self.ctx.presets.get(preset_id) if preset_id else None

    def _show_details(self, *_args: object) -> None:
        preset = self._selected()
        if preset is None:
            self._details.setText("No presets match. Try another category or search.")
        else:
            description = preset.description or "No description."
            self._details.setText(f"{description} Layers: {preset.layer_count}.")
        self._update_buttons()

    def _update_buttons(self) -> None:
        self._apply_button.setEnabled(self._selected() is not None)
        self._save_button.setEnabled(self.doc.layer_count > 0)

    def refresh(self) -> None:
        self._update_buttons()

    # ----------------------------------------------------------- actions --
    def _say(self, text: str) -> None:
        self._status.setText(text)

    def _apply(self) -> None:
        preset = self._selected()
        if preset is None:
            return
        mode = self._mode.currentData()
        with self.ctx.undo.transaction(f"Apply preset: {preset.name}"):
            count = self.ctx.presets.apply(self.doc, preset, mode)
        self._say(f"Applied '{preset.name}' ({count} layers).")

    def _save(self) -> None:
        name = self._name.text().strip()
        if not name:
            self._say("Give the preset a name first.")
            return
        if self.doc.layer_count == 0:
            self._say("Add a layer before saving a preset.")
            return
        try:
            preset = self.ctx.preset_store.save_from_document(self.doc, name, replace=False)
        except PresetError as exc:
            self._say(str(exc))
            return
        self._name.clear()
        self._say(f"Saved '{preset.name}'.")
