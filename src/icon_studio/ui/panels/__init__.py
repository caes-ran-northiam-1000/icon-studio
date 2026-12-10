"""Option panels for the sidebar, plus the base class and context they share.

Each panel edits the document through PanelBase.edit() or edit_document(),
which wrap the change in an UndoStack transaction. Sliders and colour pickers
pass a coalesce key, so a drag becomes one undo step.

Panels refresh when the document changes and ignore their own edits while
they apply one. When a session replaces the document (New or Open), the main
window calls bind() on every panel with the new document.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any

from PySide6.QtWidgets import QComboBox, QFormLayout, QGroupBox, QLayout, QVBoxLayout, QWidget

from ...core.undo import UndoStack
from ...model.document import Change, IconDocument
from ...model.layer import Layer
from ...presets import PresetLibrary
from ...services.preset_store import PresetStore
from ...services.settings import Settings

__all__ = ["PanelBase", "PanelContext", "form_group", "select_data"]

LayerMutator = Callable[[Layer, Any], None]


@dataclass
class PanelContext:
    """Services a panel may use. Built once in main_window and shared by every panel."""

    document: IconDocument
    undo: UndoStack
    presets: PresetLibrary
    preset_store: PresetStore
    settings: Settings


def form_group(title: str, rows: list[tuple[str, QWidget | QLayout]]) -> QGroupBox:
    """A titled group box holding a label/field form. Empty labels leave the column blank."""
    box = QGroupBox(title)
    form = QFormLayout(box)
    for label, field in rows:
        form.addRow(label, field)
    return box


def select_data(combo: QComboBox, data: Any, *, add_missing: bool = False) -> None:
    """Select the item whose data matches. Optionally add it if it isn't listed."""
    index = combo.findData(data)
    if index < 0 and add_missing and data is not None:
        combo.addItem(str(data), data)
        index = combo.count() - 1
    if index >= 0:
        combo.setCurrentIndex(index)


class PanelBase(QWidget):
    """Common plumbing: document binding, refresh, busy guard and undoable edits."""

    title: str = ""

    def __init__(self, ctx: PanelContext, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.ctx = ctx
        self._document: IconDocument = ctx.document
        self._unsubscribe: Callable[[], None] | None = None
        self._busy = False

        self._root = QVBoxLayout(self)
        self._root.setContentsMargins(12, 12, 12, 12)
        self._root.setSpacing(10)

        self._build()
        self._root.addStretch(1)

        self.destroyed.connect(self._drop_subscription)
        self.bind(ctx.document)

    # ------------------------------------------------------------- binding --
    @property
    def doc(self) -> IconDocument:
        return self._document

    def bind(self, document: IconDocument) -> None:
        """Point the panel at a document, for example after New or Open."""
        self._drop_subscription()
        self._document = document
        self._unsubscribe = document.subscribe(self._on_document_change)
        self.refresh()

    def _drop_subscription(self, *_args: object) -> None:
        if self._unsubscribe is not None:
            self._unsubscribe()
            self._unsubscribe = None

    def _on_document_change(self, _change: Change) -> None:
        if not self._busy:
            self.refresh()

    @contextmanager
    def quiet(self) -> Iterator[None]:
        """Ignore document notifications and widget signals while syncing or editing."""
        previous = self._busy
        self._busy = True
        try:
            yield
        finally:
            self._busy = previous

    # ----------------------------------------------------------- overrides --
    def _build(self) -> None:
        raise NotImplementedError

    def refresh(self) -> None:
        """Copy document state into the widgets. Subclasses override."""

    # ------------------------------------------------------------- editing --
    def _key(self, name: str) -> str | None:
        """Coalesce key for one control on one layer, so a drag merges into one undo step."""
        layer = self.doc.selected_layer
        return f"{name}:{layer.id}" if layer is not None else None

    def edit(
        self,
        label: str,
        mutate: Callable[[Layer], None],
        *,
        key: str | None = None,
        index: int | None = None,
        allow_locked: bool = False,
    ) -> bool:
        """Change one layer inside an undo transaction. Returns False if nothing was changed."""
        doc = self.doc
        target = doc.selected if index is None else index
        if target is None:
            return False
        current = doc.get_layer(target)
        if current.locked and not allow_locked:
            return False

        with self.quiet(), self.ctx.undo.transaction(label, key):
            updated = current.copy()
            mutate(updated)
            doc.replace_layer(target, updated)
        return True

    def edit_document(
        self,
        label: str,
        mutate: Callable[[IconDocument], None],
        *,
        key: str | None = None,
    ) -> None:
        """Change document-level state (canvas, background) inside an undo transaction."""
        with self.quiet(), self.ctx.undo.transaction(label, key):
            mutate(self.doc)

    def _on_value(self, label: str, key: str | None, mutate: LayerMutator, value: Any) -> None:
        """Generic handler for a control whose value maps straight to one layer property."""
        if self._busy:
            return
        self.edit(label, lambda layer: mutate(layer, value),
                  key=self._key(key) if key else None)
