"""Preset library: built-in packs, JSON packs, and user presets, merged.

Load order decides which pack wins when two share an id:
    1. built-in Python packs (this package)
    2. JSON packs in data/presets/      (override built-in packs with the same id)
    3. user packs in the user folder    (override both)

Applying a preset never edits the preset itself. It copies the layers into a
document, so a preset is always the same no matter how the icon changes.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from pathlib import Path
from typing import Final

from ..config import PRESET_DIR
from ..model.document import IconDocument
from ..model.layer import Layer
from ..model.validate import Issue
from . import badges, extended, geometric, monogram, tech_ui, user
from .loader import (
    Preset,
    PresetError,
    PresetPack,
    drop_shadow,
    glyph,
    gradient,
    image,
    layer,
    load_pack_folder,
    make_preset,
    pack_from_dict,
    preset_from_dict,
    slugify,
    solid,
    symbol,
    text,
)
from .user import build_user_pack, preset_from_document

APPLY_REPLACE: Final = "replace"
APPLY_APPEND: Final = "append"
APPLY_MODES: Final = (APPLY_REPLACE, APPLY_APPEND)

BUILTIN_PACKS: Final[tuple[PresetPack, ...]] = (
    geometric.PACK,
    badges.PACK,
    monogram.PACK,
    tech_ui.PACK,
    *extended.PACKS,
)

_log = logging.getLogger("icon_studio.presets")


class PresetLibrary:
    """Holds every loaded pack and answers questions for the UI.

    The UI never reads pack files directly. It asks the library for categories,
    presets, search results, and applies a chosen preset to a document.
    """

    def __init__(self) -> None:
        self._packs: dict[str, PresetPack] = {}
        self._order: list[str] = []
        self.issues: list[Issue] = []
        self._listeners: list[Callable[[], None]] = []

    # ------------------------------------------------------------ loading --
    def add_pack(self, pack: PresetPack) -> None:
        """Add a pack. A later pack with the same id replaces the earlier one in place."""
        if pack.id not in self._packs:
            self._order.append(pack.id)
        self._packs[pack.id] = pack

    def load_builtin(self) -> None:
        for pack in BUILTIN_PACKS:
            self.add_pack(pack)

    def load_folder(self, folder: Path, tag: str) -> list[Issue]:
        packs, found = load_pack_folder(folder, tag)
        for pack in packs:
            self.add_pack(pack)
        self.issues.extend(found)
        return found

    def reload(self, json_dir: Path = PRESET_DIR) -> None:
        """Rebuild the library from every source. Call after files change on disk."""
        self._packs.clear()
        self._order.clear()
        self.issues.clear()

        self.load_builtin()
        self.load_folder(json_dir, "json")

        user_packs, user_issues = user.load_user_presets()
        for pack in user_packs:
            self.add_pack(pack)
        self.issues.extend(user_issues)

        for issue in self.issues:
            _log.warning("Preset issue: %s", issue)
        self._notify()

    def add_user_preset(self, preset: Preset) -> None:
        """Add a preset to the in-memory user pack. Persisting it is preset_store's job."""
        existing = self._packs.get(user.USER_PACK_ID)
        presets = list(existing.presets) if existing else []
        presets = [p for p in presets if p.id != preset.id] + [preset]
        self.add_pack(build_user_pack(presets))
        self._notify()

    def remove_user_preset(self, preset_id: str) -> bool:
        existing = self._packs.get(user.USER_PACK_ID)
        if existing is None:
            return False
        remaining = [p for p in existing.presets if p.id != preset_id]
        if len(remaining) == len(existing.presets):
            return False
        self.add_pack(build_user_pack(remaining, existing.title))
        self._notify()
        return True

    # ----------------------------------------------------------- listeners --
    def subscribe(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Run listener when packs change. Returns an unsubscribe function."""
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
                _log.exception("Preset listener failed")

    # -------------------------------------------------------------- queries --
    def packs(self) -> list[PresetPack]:
        return [self._packs[pack_id] for pack_id in self._order]

    def categories(self) -> list[str]:
        """Category names in load order, for the first dropdown."""
        return [pack.title for pack in self.packs()]

    def presets(self, category: str | None = None) -> list[Preset]:
        """Presets in one category, or every preset when category is None."""
        out: list[Preset] = []
        for pack in self.packs():
            if category is None or pack.title == category:
                out.extend(pack.presets)
        return out

    def get(self, preset_id: str) -> Preset | None:
        for pack in self.packs():
            for preset in pack.presets:
                if preset.id == preset_id:
                    return preset
        return None

    def search(self, query: str) -> list[Preset]:
        """Case-insensitive match against name, description, category and tags."""
        needle = query.strip().lower()
        if not needle:
            return self.presets()
        matches: list[Preset] = []
        for preset in self.presets():
            haystack = " ".join(
                [preset.name, preset.description, preset.category, *preset.tags]
            ).lower()
            if needle in haystack:
                matches.append(preset)
        return matches

    # ------------------------------------------------------------ applying --
    def apply(self, doc: IconDocument, preset: Preset, mode: str = APPLY_REPLACE) -> int:
        """Copy a preset into doc. Returns the number of layers added.

        replace  clears the document's layers first; the preset's canvas and
                 background also take effect if the preset sets them
        append   adds the preset's layers on top of the existing ones

        Call inside an UndoStack transaction so the change can be undone.
        """
        if mode not in APPLY_MODES:
            raise ValueError(f"mode must be one of {APPLY_MODES}, got {mode!r}")

        incoming = preset.to_document(doc.name)

        if mode == APPLY_REPLACE:
            doc.clear_layers()
            if preset.canvas_size is not None:
                doc.canvas_size = incoming.canvas_size
            doc.background = incoming.background

        added: list[Layer] = []
        for layer_obj in incoming.layers:
            added.append(doc.add_layer(layer_obj))
        return len(added)


_default: PresetLibrary | None = None


def default_library() -> PresetLibrary:
    """Shared library for the app. Created and loaded on first use."""
    global _default
    if _default is None:
        _default = PresetLibrary()
        _default.reload()
    return _default


__all__ = [
    "APPLY_APPEND",
    "APPLY_MODES",
    "APPLY_REPLACE",
    "BUILTIN_PACKS",
    "Preset",
    "PresetError",
    "PresetLibrary",
    "PresetPack",
    "build_user_pack",
    "default_library",
    "drop_shadow",
    "glyph",
    "gradient",
    "image",
    "layer",
    "load_pack_folder",
    "make_preset",
    "pack_from_dict",
    "preset_from_dict",
    "preset_from_document",
    "slugify",
    "solid",
    "symbol",
    "text",
]
