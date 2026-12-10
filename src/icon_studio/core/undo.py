"""Transactional undo and redo built on IconDocument snapshots.

Usage:
    stack = UndoStack(doc)
    with stack.transaction("Move layer"):
        doc.move_layer(2, 0)

The stack compares the state before and after the block. If nothing changed,
no history entry is added. Selection changes alone never create an entry, so
clicking through layers doesn't fill the history.

Repeated edits to the same control can share one entry with coalesce_key. For
example, dragging a slider from 10 to 40 becomes one undo step instead of thirty.
"""

from __future__ import annotations

import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, replace

from ..config import UNDO_LIMIT
from ..model.document import DocumentState, IconDocument

DEFAULT_COALESCE_WINDOW: float = 0.8   # seconds between edits that still merge


@dataclass
class _Entry:
    label: str
    before: DocumentState
    after: DocumentState
    key: str | None
    stamp: float


Listener = Callable[[], None]


def _content(state: DocumentState) -> DocumentState:
    """A state with selection removed, so selection-only changes compare equal."""
    return replace(state, selected=None)


class UndoStack:
    def __init__(
        self,
        doc: IconDocument,
        limit: int = UNDO_LIMIT,
        coalesce_window: float = DEFAULT_COALESCE_WINDOW,
    ) -> None:
        self._doc = doc
        self._limit = max(1, int(limit))
        self._window = coalesce_window
        self._undo: list[_Entry] = []
        self._redo: list[_Entry] = []
        self._open: tuple[str, str | None, DocumentState] | None = None
        self._depth = 0
        self._applying = False
        self._listeners: list[Listener] = []

    # ------------------------------------------------------------- state --
    @property
    def document(self) -> IconDocument:
        return self._doc

    @property
    def can_undo(self) -> bool:
        return bool(self._undo)

    @property
    def can_redo(self) -> bool:
        return bool(self._redo)

    @property
    def undo_label(self) -> str | None:
        return self._undo[-1].label if self._undo else None

    @property
    def redo_label(self) -> str | None:
        return self._redo[-1].label if self._redo else None

    @property
    def history(self) -> list[str]:
        """Labels of undoable steps, oldest first."""
        return [entry.label for entry in self._undo]

    def subscribe(self, listener: Listener) -> Callable[[], None]:
        """Register a callback that runs when history changes. Returns an unsubscribe function."""
        self._listeners.append(listener)

        def unsubscribe() -> None:
            if listener in self._listeners:
                self._listeners.remove(listener)

        return unsubscribe

    def _notify(self) -> None:
        for listener in list(self._listeners):
            try:
                listener()
            except Exception:
                pass  # a broken listener must not break editing

    def clear(self) -> None:
        self._undo.clear()
        self._redo.clear()
        self._notify()

    def reset(self, doc: IconDocument) -> None:
        """Point the stack at a new document, for example after opening a project."""
        if self._open is not None:
            raise RuntimeError("Cannot reset while a transaction is open")
        self._doc = doc
        self.clear()

    # ------------------------------------------------------- transactions --
    @contextmanager
    def transaction(self, label: str, coalesce_key: str | None = None) -> Iterator[None]:
        """Group edits into one undo step. Nested blocks join the outermost one."""
        if self._applying:
            yield
            return

        if self._depth == 0:
            self._open = (label, coalesce_key, self._doc.snapshot())
        self._depth += 1
        try:
            yield
        finally:
            self._depth -= 1
            if self._depth == 0:
                self._close_open()

    def _close_open(self) -> None:
        if self._open is None:
            return
        label, key, before = self._open
        self._open = None

        after = self._doc.snapshot()
        if _content(after) == _content(before):
            return

        now = time.monotonic()
        top = self._undo[-1] if self._undo else None
        if (
            key is not None
            and top is not None
            and top.key == key
            and now - top.stamp <= self._window
        ):
            top.after = after
            top.stamp = now
        else:
            self._undo.append(_Entry(label, before, after, key, now))
            while len(self._undo) > self._limit:
                self._undo.pop(0)

        self._redo.clear()
        self._notify()

    # ------------------------------------------------------------- undo/redo --
    def undo(self) -> bool:
        """Revert the last step. Returns False if there is nothing to undo."""
        if self._open is not None or not self._undo:
            return False
        entry = self._undo.pop()
        self._restore(entry.before)
        self._redo.append(entry)
        self._notify()
        return True

    def redo(self) -> bool:
        """Re-apply the last undone step. Returns False if there is nothing to redo."""
        if self._open is not None or not self._redo:
            return False
        entry = self._redo.pop()
        self._restore(entry.after)
        self._undo.append(entry)
        self._notify()
        return True

    def _restore(self, state: DocumentState) -> None:
        self._applying = True
        try:
            self._doc.restore(state)
        finally:
            self._applying = False
