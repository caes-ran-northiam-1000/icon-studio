"""Layers panel: the layer stack, add, duplicate, delete, reorder, hide and lock.

The list shows the top layer first, the way designers expect. Document index 0
is the bottom layer, so rows and indexes are converted in one place.

Structural edits (add, delete, reorder) run in an undo transaction without
the quiet guard, so the list refreshes from the document notification.
Property edits (rename, hide, lock) use edit() and then refresh explicitly.
"""

from __future__ import annotations

from collections.abc import Callable

from PySide6.QtWidgets import QGridLayout, QLineEdit, QListWidget, QPushButton

from ...model.document import IconDocument
from ...model.layer import Layer
from . import PanelBase, form_group


def _flip_visible(layer: Layer) -> None:
    layer.visible = not layer.visible


def _flip_locked(layer: Layer) -> None:
    layer.locked = not layer.locked


def _set_name(layer: Layer, name: str) -> None:
    layer.name = name


class LayersPanel(PanelBase):
    title = "Layers"

    def _build(self) -> None:
        self._list = QListWidget()
        self._list.currentRowChanged.connect(self._on_row)

        self._name = QLineEdit()
        self._name.setPlaceholderText("Layer name")
        self._name.editingFinished.connect(self._rename)

        self._buttons: dict[str, QPushButton] = {}
        actions: list[tuple[str, str, Callable[[], None]]] = [
            ("add", "Add", self._add),
            ("duplicate", "Duplicate", self._duplicate),
            ("delete", "Delete", self._delete),
            ("up", "Move up", self._move_up),
            ("down", "Move down", self._move_down),
            ("visible", "Hide", self._toggle_visible),
            ("lock", "Lock", self._toggle_locked),
        ]
        grid = QGridLayout()
        for position, (key, text, handler) in enumerate(actions):
            button = QPushButton(text)
            button.clicked.connect(handler)
            self._buttons[key] = button
            grid.addWidget(button, position // 2, position % 2)

        self._root.addWidget(self._list, 1)
        self._root.addWidget(form_group("Selected layer", [("Name", self._name)]))
        self._root.addLayout(grid)

    # ----------------------------------------------------------- mapping --
    def _row_to_index(self, row: int) -> int:
        return len(self.doc.layers) - 1 - row

    def _index_to_row(self, index: int) -> int:
        return len(self.doc.layers) - 1 - index

    # ------------------------------------------------------------ sync --
    def refresh(self) -> None:
        doc = self.doc
        layers = doc.layers

        self._list.blockSignals(True)
        self._list.clear()
        for index in reversed(range(len(layers))):
            layer = layers[index]
            flags = []
            if not layer.visible:
                flags.append("hidden")
            if layer.locked:
                flags.append("locked")
            text = layer.name + (f"  [{', '.join(flags)}]" if flags else "")
            self._list.addItem(text)
        if doc.selected is not None:
            self._list.setCurrentRow(self._index_to_row(doc.selected))
        self._list.blockSignals(False)

        layer = doc.selected_layer
        has = layer is not None
        free = has and not layer.locked
        self._name.setText(layer.name if has else "")
        self._name.setEnabled(free)
        self._buttons["add"].setEnabled(True)
        self._buttons["duplicate"].setEnabled(has)
        self._buttons["delete"].setEnabled(free)
        self._buttons["up"].setEnabled(free)
        self._buttons["down"].setEnabled(free)
        self._buttons["visible"].setEnabled(has)
        self._buttons["lock"].setEnabled(has)
        self._buttons["visible"].setText("Show" if has and not layer.visible else "Hide")
        self._buttons["lock"].setText("Unlock" if has and layer.locked else "Lock")

    # --------------------------------------------------------- selection --
    def _on_row(self, row: int) -> None:
        if self._busy:
            return
        self.doc.select(None if row < 0 else self._row_to_index(row))

    # ------------------------------------------------------- structure --
    def _run(self, label: str, action: Callable[[IconDocument], object]) -> None:
        with self.ctx.undo.transaction(label):
            action(self.doc)

    def _add(self) -> None:
        self._run("Add layer", lambda doc: doc.add_layer())

    def _duplicate(self) -> None:
        index = self.doc.selected
        if index is None:
            return
        self._run("Duplicate layer", lambda doc: doc.duplicate_layer(index))

    def _delete(self) -> None:
        index = self.doc.selected
        if index is None or self.doc.get_layer(index).locked:
            return
        self._run("Delete layer", lambda doc: doc.remove_layer(index))

    def _move_up(self) -> None:
        index = self.doc.selected
        if index is None or index >= len(self.doc.layers) - 1 or self.doc.get_layer(index).locked:
            return
        self._run("Move layer up", lambda doc: doc.move_layer(index, index + 1))

    def _move_down(self) -> None:
        index = self.doc.selected
        if index is None or index <= 0 or self.doc.get_layer(index).locked:
            return
        self._run("Move layer down", lambda doc: doc.move_layer(index, index - 1))

    # ------------------------------------------------------- properties --
    def _toggle_visible(self) -> None:
        index = self.doc.selected
        if index is None:
            return
        self.edit("Toggle visibility", _flip_visible, index=index, allow_locked=True)
        self.refresh()

    def _toggle_locked(self) -> None:
        index = self.doc.selected
        if index is None:
            return
        self.edit("Toggle lock", _flip_locked, index=index, allow_locked=True)
        self.refresh()

    def _rename(self) -> None:
        index = self.doc.selected
        if index is None:
            return
        name = self._name.text().strip()
        if not name or name == self.doc.get_layer(index).name:
            return
        self.edit("Rename layer", lambda layer: _set_name(layer, name), index=index)
        self.refresh()
