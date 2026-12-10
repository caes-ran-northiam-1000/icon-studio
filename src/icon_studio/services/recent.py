"""Recent projects, folders and images, stored in settings.

Entries are kept newest first, with a separate limit for each kind. Paths are
resolved when added, so the same file opened through two routes counts once.
prune() removes entries whose files have been moved or deleted.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Final

from PySide6.QtCore import QObject, Signal

from .settings import Settings

RECENT_KEY: Final = "recent/items"

_log = logging.getLogger("icon_studio.services.recent")


class RecentKind(str, Enum):
    PROJECT = "project"
    FOLDER = "folder"
    IMAGE = "image"


@dataclass(frozen=True)
class RecentEntry:
    kind: RecentKind
    path: str
    opened_at: str   # ISO 8601, UTC

    @property
    def location(self) -> Path:
        return Path(self.path)

    @property
    def exists(self) -> bool:
        target = self.location
        return target.is_dir() if self.kind is RecentKind.FOLDER else target.is_file()

    def to_dict(self) -> dict[str, str]:
        return {"kind": self.kind.value, "path": self.path, "opened_at": self.opened_at}

    @classmethod
    def from_dict(cls, data: object) -> RecentEntry | None:
        """Read one stored entry. Returns None for anything malformed, so it's dropped quietly."""
        if not isinstance(data, dict):
            return None
        try:
            kind = RecentKind(data["kind"])
        except (KeyError, ValueError):
            return None
        path = str(data.get("path") or "").strip()
        if not path:
            return None
        return cls(kind=kind, path=path, opened_at=str(data.get("opened_at") or ""))


def _normalize(path: Path | str) -> str:
    resolved = Path(path).expanduser()
    try:
        resolved = resolved.resolve()
    except OSError:
        pass
    return str(resolved)


class RecentItems(QObject):
    """Recent lists for projects, folders and images. Emits changed after any update."""

    changed = Signal()

    def __init__(self, settings: Settings, limit: int | None = None,
                 parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._settings = settings
        self._limit_override = limit
        self._entries: list[RecentEntry] = self._load()

    # ------------------------------------------------------------- persistence --
    def _load(self) -> list[RecentEntry]:
        text = self._settings.raw_text(RECENT_KEY)
        if not text:
            return []
        try:
            data = json.loads(text)
        except json.JSONDecodeError:
            _log.warning("Recent list was unreadable, starting empty")
            return []
        if not isinstance(data, list):
            return []
        entries = (RecentEntry.from_dict(item) for item in data)
        return [entry for entry in entries if entry is not None]

    def _save(self) -> None:
        payload = json.dumps([entry.to_dict() for entry in self._entries])
        self._settings.set_raw_text(RECENT_KEY, payload)

    @property
    def limit(self) -> int:
        if self._limit_override is not None:
            return self._limit_override
        return int(self._settings.get("recent/limit"))

    def _trim(self) -> None:
        counts: dict[RecentKind, int] = {}
        kept: list[RecentEntry] = []
        for entry in self._entries:
            used = counts.get(entry.kind, 0)
            if used < self.limit:
                kept.append(entry)
                counts[entry.kind] = used + 1
        self._entries = kept

    def _commit(self) -> None:
        self._save()
        self.changed.emit()

    # ------------------------------------------------------------------ updates --
    def add(self, kind: RecentKind, path: Path | str) -> RecentEntry:
        """Record a file or folder as just used. Moves it to the top if already listed."""
        key = _normalize(path)
        entry = RecentEntry(
            kind=kind,
            path=key,
            opened_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        )
        self._entries = [e for e in self._entries if not (e.kind is kind and e.path == key)]
        self._entries.insert(0, entry)
        self._trim()
        self._commit()
        return entry

    def remove(self, kind: RecentKind, path: Path | str) -> bool:
        key = _normalize(path)
        before = len(self._entries)
        self._entries = [e for e in self._entries if not (e.kind is kind and e.path == key)]
        if len(self._entries) == before:
            return False
        self._commit()
        return True

    def clear(self, kind: RecentKind | None = None) -> None:
        if kind is None:
            self._entries.clear()
        else:
            self._entries = [e for e in self._entries if e.kind is not kind]
        self._commit()

    def prune(self) -> int:
        """Drop entries whose files or folders no longer exist. Returns how many were removed."""
        kept = [e for e in self._entries if e.exists]
        removed = len(self._entries) - len(kept)
        if removed:
            self._entries = kept
            self._commit()
        return removed

    # ------------------------------------------------------------------ queries --
    def items(self, kind: RecentKind | None = None, *, existing_only: bool = False) -> list[RecentEntry]:
        return [
            e for e in self._entries
            if (kind is None or e.kind is kind) and (not existing_only or e.exists)
        ]

    def last_folder(self) -> Path | None:
        """The most recently used folder that still exists, or None."""
        folders = self.items(RecentKind.FOLDER, existing_only=True)
        return folders[0].location if folders else None
