"""IconDocument: the layers, canvas and metadata that make up one icon.

The document is the single source of truth. The UI edits it through the
methods below, and the renderer reads it. Listeners are told what changed so
views can refresh. The document never imports Qt, so it's easy to test.

Every mutating method notifies listeners and marks the document dirty.
Selection changes notify listeners but don't mark the document dirty.
"""

from __future__ import annotations

import copy
import logging
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from typing import Final

from ..config import DEFAULT_CANVAS_SIZE, MAX_CANVAS_SIZE, MIN_CANVAS_SIZE
from .layer import Layer, new_id
from .style import Fill

MAX_LAYERS: Final = 200
DEFAULT_NAME: Final = "Untitled icon"

_log = logging.getLogger(__name__)


class Change(str, Enum):
    """What kind of change happened, passed to every listener."""

    LAYERS = "layers"          # layers added, removed, moved, duplicated or edited
    CANVAS = "canvas"          # canvas size changed
    BACKGROUND = "background"  # background fill changed
    SELECTION = "selection"    # selected layer changed (not dirtying)
    META = "meta"              # name or author changed
    RESTORE = "restore"        # whole state restored, for example by undo


Listener = Callable[[Change], None]


@dataclass(frozen=True)
class DocumentState:
    """Immutable snapshot of a document, used by the undo stack."""

    name: str
    canvas_size: int
    background: Fill | None
    layers: tuple[Layer, ...]
    selected: int | None


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _clean_name(name: str) -> str:
    return (name or "").strip() or DEFAULT_NAME


def _check_canvas(size: int) -> int:
    size = int(size)
    if not MIN_CANVAS_SIZE <= size <= MAX_CANVAS_SIZE:
        raise ValueError(f"canvas size must be {MIN_CANVAS_SIZE}..{MAX_CANVAS_SIZE}, got {size}")
    return size


class IconDocument:
    """One icon: a canvas, an optional background, and an ordered layer stack.

    Layers are stored bottom to top. Index 0 is drawn first, so it sits at the
    back.
    """

    def __init__(
        self,
        name: str = DEFAULT_NAME,
        canvas_size: int = DEFAULT_CANVAS_SIZE,
        background: Fill | None = None,
        layers: Iterable[Layer] = (),
    ) -> None:
        self._name = _clean_name(name)
        self._canvas_size = _check_canvas(canvas_size)
        self._background = background
        self._layers: list[Layer] = []
        self._selected: int | None = None
        self._listeners: list[Listener] = []
        self._dirty = False

        self.author: str = ""
        self.created_at: str = _now()
        self.modified_at: str = self.created_at

        for layer in layers:
            self._layers.append(self._adopt(layer))
        if self._layers:
            self._selected = 0

    # ------------------------------------------------------------ properties --
    @property
    def name(self) -> str:
        return self._name

    @name.setter
    def name(self, value: str) -> None:
        self._name = _clean_name(value)
        self._touch(Change.META)

    @property
    def canvas_size(self) -> int:
        return self._canvas_size

    @canvas_size.setter
    def canvas_size(self, value: int) -> None:
        self._canvas_size = _check_canvas(value)
        self._touch(Change.CANVAS)

    @property
    def background(self) -> Fill | None:
        return self._background

    @background.setter
    def background(self, value: Fill | None) -> None:
        self._background = value.copy() if value is not None else None
        self._touch(Change.BACKGROUND)

    @property
    def layers(self) -> tuple[Layer, ...]:
        """Read-only view of the layers, bottom to top."""
        return tuple(self._layers)

    @property
    def layer_count(self) -> int:
        return len(self._layers)

    @property
    def selected(self) -> int | None:
        return self._selected

    @property
    def selected_layer(self) -> Layer | None:
        return self._layers[self._selected] if self._selected is not None else None

    @property
    def is_dirty(self) -> bool:
        return self._dirty

    # ------------------------------------------------------------ listeners --
    def subscribe(self, listener: Listener) -> Callable[[], None]:
        """Register a listener. Returns a function that unsubscribes it."""
        self._listeners.append(listener)

        def unsubscribe() -> None:
            if listener in self._listeners:
                self._listeners.remove(listener)

        return unsubscribe

    def _emit(self, change: Change) -> None:
        for listener in list(self._listeners):
            try:
                listener(change)
            except Exception:  # a broken view must not break the document
                _log.exception("Document listener failed for %s", change.value)

    def _touch(self, change: Change) -> None:
        self._dirty = True
        self.modified_at = _now()
        self._emit(change)

    def mark_clean(self) -> None:
        """Call after a successful save."""
        self._dirty = False

    # ----------------------------------------------------------- layer lookup --
    def get_layer(self, index: int) -> Layer:
        self._check_index(index)
        return self._layers[index]

    def index_of(self, layer_id: str) -> int | None:
        for i, layer in enumerate(self._layers):
            if layer.id == layer_id:
                return i
        return None

    def _check_index(self, index: int) -> None:
        if not 0 <= index < len(self._layers):
            raise IndexError(f"layer index {index} out of range (have {len(self._layers)})")

    # ---------------------------------------------------------- layer editing --
    def _adopt(self, layer: Layer) -> Layer:
        """Return a private copy of layer with an id unique in this document."""
        if len(self._layers) >= MAX_LAYERS:
            raise ValueError(f"A document can hold at most {MAX_LAYERS} layers")
        new = layer.copy()
        taken = {existing.id for existing in self._layers}
        if new.id in taken:
            new.id = new_id()
        return new

    def _default_name(self) -> str:
        return f"Layer {len(self._layers) + 1}"

    def select(self, index: int | None) -> None:
        """Select a layer by index, or pass None to clear the selection."""
        if index is not None:
            self._check_index(index)
        if index != self._selected:
            self._selected = index
            self._emit(Change.SELECTION)

    def add_layer(self, layer: Layer | None = None, index: int | None = None) -> Layer:
        """Insert a layer (a new empty one by default) and select it."""
        source = layer if layer is not None else Layer(name=self._default_name())
        new = self._adopt(source)
        pos = len(self._layers) if index is None else max(0, min(index, len(self._layers)))
        self._layers.insert(pos, new)
        self._selected = pos
        self._touch(Change.LAYERS)
        return new

    def remove_layer(self, index: int) -> Layer:
        """Remove and return a layer, keeping the selection on a sensible neighbour."""
        self._check_index(index)
        removed = self._layers.pop(index)
        if not self._layers:
            self._selected = None
        elif self._selected is not None:
            if index < self._selected:
                self._selected -= 1
            elif index == self._selected:
                self._selected = min(index, len(self._layers) - 1)
        self._touch(Change.LAYERS)
        return removed

    def move_layer(self, src: int, dst: int) -> None:
        """Move a layer to a new position. The selection follows the moved layer."""
        self._check_index(src)
        dst = max(0, min(dst, len(self._layers) - 1))
        if src == dst:
            return
        was_selected = self._selected == src
        layer = self._layers.pop(src)
        self._layers.insert(dst, layer)
        if was_selected:
            self._selected = dst
        self._touch(Change.LAYERS)

    def duplicate_layer(self, index: int) -> Layer:
        """Insert a copy directly above the source layer and select it."""
        self._check_index(index)
        source = self._layers[index]
        copied = source.copy()
        copied.id = new_id()
        copied.name = f"{source.name} copy"
        self._layers.insert(index + 1, copied)
        self._selected = index + 1
        self._touch(Change.LAYERS)
        return copied

    def replace_layer(self, index: int, layer: Layer) -> None:
        """Swap in an edited copy of a layer. The layer keeps its original id."""
        self._check_index(index)
        new = layer.copy()
        new.id = self._layers[index].id
        self._layers[index] = new
        self._touch(Change.LAYERS)

    def clear_layers(self) -> None:
        self._layers.clear()
        self._selected = None
        self._touch(Change.LAYERS)

    # ------------------------------------------------------------ undo support --
    def snapshot(self) -> DocumentState:
        """Return an independent copy of the current state."""
        return DocumentState(
            name=self._name,
            canvas_size=self._canvas_size,
            background=copy.deepcopy(self._background),
            layers=tuple(layer.copy() for layer in self._layers),
            selected=self._selected,
        )

    def restore(self, state: DocumentState) -> None:
        """Replace the whole document with a snapshot, used by undo and redo."""
        self._name = state.name
        self._canvas_size = state.canvas_size
        self._background = copy.deepcopy(state.background)
        self._layers = [layer.copy() for layer in state.layers]
        self._selected = state.selected
        self._touch(Change.RESTORE)

    # ------------------------------------------------------------------ copies --
    def copy(self) -> IconDocument:
        """Return an independent document with no listeners attached."""
        clone = IconDocument(
            name=self._name,
            canvas_size=self._canvas_size,
            background=copy.deepcopy(self._background),
            layers=[layer.copy() for layer in self._layers],
        )
        clone.author = self.author
        clone.created_at = self.created_at
        clone.modified_at = self.modified_at
        clone._selected = self._selected
        clone._dirty = self._dirty
        return clone
