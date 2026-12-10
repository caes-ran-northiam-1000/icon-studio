"""Unicode glyph catalog with search. Pure Python: no Qt imports.

The built-in list covers common UI and note-taking symbols. A JSON file at
data/glyphs/glyphs.json can add more or replace an entry with the same
character, so the catalog grows without code changes.

Whether a glyph draws depends on the fonts installed. core/fonts.py chooses a
family that contains each character. This module only says what exists.
"""

from __future__ import annotations

import json
import logging
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

from ..config import GLYPH_FILE

GLYPH_FORMAT: Final = "icon-studio-glyphs"
GLYPH_VERSION: Final = 1
UNCATEGORIZED: Final = "Other"

_log = logging.getLogger("icon_studio.library.glyphs")


@dataclass(frozen=True)
class Glyph:
    char: str
    name: str
    category: str = UNCATEGORIZED
    tags: tuple[str, ...] = ()

    @property
    def codepoint(self) -> str:
        return f"U+{ord(self.char):04X}"

    @property
    def label(self) -> str:
        """Text for dropdowns: the glyph followed by its name."""
        return f"{self.char}  {self.name}"


BUILTIN: Final[tuple[Glyph, ...]] = (
    # Shapes
    Glyph("●", "Circle", "Shapes", ("dot", "round")),
    Glyph("■", "Square", "Shapes", ("box",)),
    Glyph("▲", "Triangle", "Shapes", ("up", "warning")),
    Glyph("◆", "Diamond", "Shapes", ("gem",)),
    Glyph("★", "Star", "Shapes", ("favorite", "rating")),
    Glyph("☆", "Outline Star", "Shapes", ("favorite", "rating")),
    Glyph("♥", "Heart", "Shapes", ("love", "like")),
    Glyph("✦", "Sparkle", "Shapes", ("ai", "magic")),
    # Marks and actions
    Glyph("✔", "Check", "Marks", ("done", "ok", "success")),
    Glyph("✕", "Cross", "Marks", ("close", "cancel")),
    Glyph("✚", "Plus", "Marks", ("add", "new")),
    Glyph("➜", "Arrow", "Marks", ("next", "forward")),
    Glyph("➤", "Pointer", "Marks", ("send", "next")),
    Glyph("↻", "Refresh", "Marks", ("reload", "sync")),
    Glyph("⚠", "Warning", "Marks", ("alert", "caution")),
    Glyph("ⓘ", "Info", "Marks", ("help", "about")),
    Glyph("⚑", "Flag", "Marks", ("bookmark", "report")),
    Glyph("⏻", "Power", "Marks", ("on", "off")),
    # Objects and tools
    Glyph("✎", "Pencil", "Objects", ("write", "edit", "notes")),
    Glyph("✏", "Pencil Solid", "Objects", ("write", "edit")),
    Glyph("✂", "Scissors", "Objects", ("cut",)),
    Glyph("✉", "Envelope", "Objects", ("mail", "message")),
    Glyph("☎", "Phone", "Objects", ("call", "contact")),
    Glyph("⌂", "Home", "Objects", ("house", "start")),
    Glyph("⚙", "Gear", "Objects", ("settings", "options")),
    Glyph("⌕", "Search", "Objects", ("find", "magnify")),
    # Keys
    Glyph("⌘", "Command", "Keys", ("mac", "cmd")),
    Glyph("⌥", "Option", "Keys", ("alt",)),
    Glyph("⇧", "Shift", "Keys", ("upper",)),
    Glyph("⎋", "Escape", "Keys", ("esc",)),
    Glyph("⏎", "Return", "Keys", ("enter",)),
    Glyph("⌫", "Delete", "Keys", ("backspace",)),
    # Nature, weather and media
    Glyph("☀", "Sun", "Nature", ("day", "light", "weather")),
    Glyph("☾", "Moon", "Nature", ("night", "dark")),
    Glyph("☁", "Cloud", "Nature", ("weather", "sync")),
    Glyph("☂", "Umbrella", "Nature", ("rain",)),
    Glyph("❄", "Snowflake", "Nature", ("winter", "cold")),
    Glyph("⚡", "Bolt", "Nature", ("energy", "fast")),
    Glyph("♪", "Note", "Media", ("music", "sound")),
    Glyph("♫", "Notes", "Media", ("music", "sound")),
    Glyph("✈", "Plane", "Media", ("travel", "flight")),
)


def describe_character(char: str) -> str:
    """The Unicode name of a character, title-cased, for characters with no catalog entry."""
    return unicodedata.name(char, "Unnamed glyph").title()


def glyph_from_dict(data: Any) -> Glyph:
    """Build a Glyph from one JSON entry. Raises ValueError with a readable reason."""
    if not isinstance(data, dict):
        raise ValueError("must be an object")

    char = data.get("char")
    if not isinstance(char, str) or len(char.strip()) != 1:
        raise ValueError("'char' must be exactly one character")
    char = char.strip()

    name = str(data.get("name") or "").strip() or describe_character(char)
    category = str(data.get("category") or UNCATEGORIZED).strip() or UNCATEGORIZED

    tags = data.get("tags", [])
    if not isinstance(tags, list) or not all(isinstance(t, str) for t in tags):
        raise ValueError("'tags' must be a list of text")

    return Glyph(
        char=char,
        name=name[:80],
        category=category[:40],
        tags=tuple(t.strip().lower() for t in tags if t.strip()),
    )


def _rank(glyph: Glyph, needle: str) -> int | None:
    """Lower is a better match. None means the glyph doesn't match at all."""
    if needle == glyph.char:
        return 0
    name = glyph.name.lower()
    if name == needle:
        return 1
    if name.startswith(needle):
        return 2
    if needle in glyph.tags:
        return 3
    if needle in name:
        return 4
    if needle in glyph.category.lower() or any(needle in tag for tag in glyph.tags):
        return 5
    return None


class GlyphCatalog:
    """Glyphs keyed by character. Later additions replace earlier ones."""

    def __init__(self, include_builtin: bool = True) -> None:
        self._by_char: dict[str, Glyph] = {}
        self.issues: list[str] = []
        if include_builtin:
            for glyph in BUILTIN:
                self.add(glyph)

    # ----------------------------------------------------------- loading --
    def add(self, glyph: Glyph) -> None:
        self._by_char[glyph.char] = glyph

    def load_file(self, path: Path = GLYPH_FILE) -> int:
        """Merge glyphs from a JSON file. Returns how many were accepted."""
        if not path.is_file():
            return 0
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            self.issues.append(f"{path.name}: {exc}")
            return 0

        if isinstance(raw, dict):
            if raw.get("format") not in (None, GLYPH_FORMAT):
                self.issues.append(f"{path.name}: not an Icon Studio glyph file")
                return 0
            entries = raw.get("glyphs")
        else:
            entries = raw

        if not isinstance(entries, list):
            self.issues.append(f"{path.name}: 'glyphs' must be a list")
            return 0

        accepted = 0
        for index, entry in enumerate(entries):
            try:
                self.add(glyph_from_dict(entry))
                accepted += 1
            except ValueError as exc:
                self.issues.append(f"{path.name} [{index}]: {exc}")
        return accepted

    # ----------------------------------------------------------- queries --
    def __len__(self) -> int:
        return len(self._by_char)

    def __contains__(self, char: object) -> bool:
        return char in self._by_char

    def get(self, char: str) -> Glyph | None:
        return self._by_char.get(char)

    def lookup(self, text: str) -> Glyph | None:
        """The catalog entry for the first character of text, if there is one."""
        return self._by_char.get(text[:1]) if text else None

    def describe(self, char: str) -> str:
        """Name for any character: the catalog name, or its Unicode name."""
        known = self._by_char.get(char)
        return known.name if known else describe_character(char)

    def categories(self) -> list[str]:
        """Category names in the order they first appear."""
        return list(dict.fromkeys(g.category for g in self._by_char.values()))

    def all(self, category: str | None = None) -> list[Glyph]:
        return [g for g in self._by_char.values() if category is None or g.category == category]

    def search(
        self,
        query: str,
        category: str | None = None,
        limit: int | None = 200,
    ) -> list[Glyph]:
        """Best matches first. Pasting the glyph itself always ranks it first."""
        needle = query.strip().lower()
        pool = self.all(category)
        if not needle:
            return pool[:limit] if limit else pool

        scored: list[tuple[int, str, Glyph]] = []
        for glyph in pool:
            rank = _rank(glyph, needle)
            if rank is not None:
                scored.append((rank, glyph.name.lower(), glyph))
        scored.sort(key=lambda item: (item[0], item[1]))

        results = [glyph for _, _, glyph in scored]
        return results[:limit] if limit else results


_default: GlyphCatalog | None = None


def default_catalog() -> GlyphCatalog:
    """Shared catalog for the app: built-in glyphs plus data/glyphs/glyphs.json."""
    global _default
    if _default is None:
        _default = GlyphCatalog()
        _default.load_file()
        for issue in _default.issues:
            _log.warning("Glyph file issue: %s", issue)
    return _default
