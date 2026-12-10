"""Open, save and autosave icon projects.

Manual saves go through model.serialize.save_document, which writes atomically
and marks the document clean. Autosaves use their own writer, because marking
the document clean would hide unsaved work from the user.

Autosave files live in AUTOSAVE_DIR, one per editing session, with a JSON
sidecar that records the original file location. After a crash, the startup
flow can list them and restore each one to the right place.

Replacing the open document (New or Open) starts a new session id. The old
session's autosave stays on disk as an orphan, so unsaved work from it can
still be recovered later.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import tempfile
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Final

from PySide6.QtCore import QObject, QTimer, Signal

from ..config import AUTOSAVE_DIR, AUTOSAVE_INTERVAL_MS, PROJECT_EXTENSION, PROJECTS_DIR
from ..model.document import IconDocument
from ..model.export import safe_stem
from ..model.serialize import DocumentLoadError, document_to_dict, load_document, save_document
from ..model.validate import Issue

META_SUFFIX: Final = ".meta.json"
MAX_AUTOSAVES: Final = 50
AUTOSAVE_GLOB: Final = f"*{PROJECT_EXTENSION}"

_log = logging.getLogger("icon_studio.services.project_io")


class ProjectError(Exception):
    """A project can't be opened, saved or recovered. The message is for the user."""


def atomic_write_text(path: Path, text: str) -> Path:
    """Write text to a temporary file beside path, then move it into place."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=".part")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp_name)
        raise
    return path


def _meta_path(autosave: Path) -> Path:
    return autosave.with_name(autosave.name + META_SUFFIX)


def _read_meta(autosave: Path) -> dict[str, Any]:
    try:
        data = json.loads(_meta_path(autosave).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


def _parse_time(text: object, fallback: Path) -> datetime:
    if isinstance(text, str):
        try:
            return datetime.fromisoformat(text)
        except ValueError:
            pass
    try:
        return datetime.fromtimestamp(fallback.stat().st_mtime, timezone.utc)
    except OSError:
        return datetime.fromtimestamp(0, timezone.utc)


@dataclass(frozen=True)
class OpenResult:
    document: IconDocument
    path: Path
    warnings: tuple[Issue, ...]


@dataclass(frozen=True)
class Recovery:
    """One autosave left behind by an earlier session."""

    autosave: Path
    session_id: str
    name: str
    original: Path | None
    saved_at: datetime

    @property
    def label(self) -> str:
        where = str(self.original) if self.original else "not saved yet"
        when = self.saved_at.astimezone().strftime("%Y-%m-%d %H:%M")
        return f"{self.name} ({where}), {when}"


def list_recoveries(folder: Path = AUTOSAVE_DIR,
                    exclude_session: str | None = None) -> list[Recovery]:
    """Autosaves from earlier sessions, newest first."""
    if not folder.is_dir():
        return []

    found: list[Recovery] = []
    for path in folder.glob(AUTOSAVE_GLOB):
        meta = _read_meta(path)
        session = str(meta.get("session") or path.name[: -len(PROJECT_EXTENSION)])
        if exclude_session is not None and session == exclude_session:
            continue
        original = meta.get("original")
        found.append(Recovery(
            autosave=path,
            session_id=session,
            name=str(meta.get("name") or path.stem),
            original=Path(original) if original else None,
            saved_at=_parse_time(meta.get("saved_at"), path),
        ))
    found.sort(key=lambda r: r.saved_at, reverse=True)
    return found


class ProjectService(QObject):
    """Owns the open document, its file path, and its autosave session."""

    pathChanged = Signal(object)   # Path | None
    saved = Signal(str)
    autosaved = Signal(str)
    failed = Signal(str)

    def __init__(
        self,
        document: IconDocument | None = None,
        *,
        autosave_dir: Path | None = None,
        interval_ms: int | None = None,
        parent: QObject | None = None,
    ) -> None:
        super().__init__(parent)
        self._doc = document if document is not None else IconDocument()
        self._path: Path | None = None
        self._session_id = uuid.uuid4().hex
        self._autosave_dir = Path(autosave_dir) if autosave_dir else AUTOSAVE_DIR

        self._timer = QTimer(self)
        self._timer.setInterval(int(interval_ms or AUTOSAVE_INTERVAL_MS))
        self._timer.timeout.connect(self.autosave_now)

    # --------------------------------------------------------------- properties --
    @property
    def document(self) -> IconDocument:
        return self._doc

    @property
    def path(self) -> Path | None:
        return self._path

    @property
    def session_id(self) -> str:
        return self._session_id

    @property
    def is_dirty(self) -> bool:
        return self._doc.is_dirty

    @property
    def display_name(self) -> str:
        base = self._path.stem if self._path else self._doc.name
        return f"{base}*" if self.is_dirty else base

    @property
    def autosave_path(self) -> Path:
        return self._autosave_dir / f"{self._session_id}{PROJECT_EXTENSION}"

    # ---------------------------------------------------------------- autosave --
    def start_autosave(self) -> None:
        self._timer.start()

    def stop_autosave(self) -> None:
        self._timer.stop()

    def set_interval_ms(self, interval_ms: int) -> None:
        self._timer.setInterval(max(1000, int(interval_ms)))

    def autosave_now(self) -> Path | None:
        """Write a recovery copy if there are unsaved changes. Returns its path, or None."""
        if not self._doc.is_dirty:
            return None
        try:
            self._autosave_dir.mkdir(parents=True, exist_ok=True)
            payload = json.dumps(document_to_dict(self._doc), indent=2, ensure_ascii=False)
            atomic_write_text(self.autosave_path, payload + "\n")

            meta = {
                "session": self._session_id,
                "name": self._doc.name,
                "original": str(self._path) if self._path else None,
                "saved_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            atomic_write_text(_meta_path(self.autosave_path),
                              json.dumps(meta, indent=2) + "\n")
        except OSError as exc:
            _log.warning("Autosave failed: %s", exc)
            self.failed.emit(f"Autosave failed: {exc.strerror or exc}")
            return None

        self._prune_autosaves()
        self.autosaved.emit(str(self.autosave_path))
        return self.autosave_path

    def discard_autosave(self) -> None:
        """Remove this session's recovery copy. Called after a successful save."""
        for path in (self.autosave_path, _meta_path(self.autosave_path)):
            with contextlib.suppress(OSError):
                path.unlink(missing_ok=True)

    def _prune_autosaves(self) -> None:
        if not self._autosave_dir.is_dir():
            return
        files = sorted(
            (p for p in self._autosave_dir.glob(AUTOSAVE_GLOB) if p != self.autosave_path),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for stale in files[MAX_AUTOSAVES - 1:]:
            with contextlib.suppress(OSError):
                stale.unlink()
                _meta_path(stale).unlink(missing_ok=True)

    def recoveries(self) -> list[Recovery]:
        """Autosaves from other sessions that the user may want to restore."""
        return list_recoveries(self._autosave_dir, exclude_session=self._session_id)

    # ------------------------------------------------------------ document swap --
    def replace_document(self, doc: IconDocument, path: Path | str | None = None) -> None:
        """Make doc the open document. Starts a new autosave session."""
        self._doc = doc
        self._path = Path(path) if path is not None else None
        self._session_id = uuid.uuid4().hex
        self.pathChanged.emit(self._path)

    def new(self) -> None:
        """Start an empty document. The caller should resolve unsaved changes first."""
        self.replace_document(IconDocument())

    def open(self, path: Path | str) -> OpenResult:
        source = Path(path)
        try:
            doc, warnings = load_document(source)
        except DocumentLoadError as exc:
            raise ProjectError(f"{source.name} could not be opened: {exc}") from exc
        except (OSError, UnicodeDecodeError) as exc:
            detail = getattr(exc, "strerror", None) or exc
            raise ProjectError(f"{source.name} could not be read: {detail}") from exc

        self.replace_document(doc, source)
        for warning in warnings:
            _log.warning("%s", warning)
        return OpenResult(document=doc, path=source, warnings=tuple(warnings))

    def recover(self, recovery: Recovery) -> OpenResult:
        """Restore an autosave as the open document, continuing its session."""
        base = recovery.original.parent if recovery.original else None
        try:
            doc, warnings = load_document(recovery.autosave, base_dir=base)
        except DocumentLoadError as exc:
            raise ProjectError(f"{recovery.name} could not be recovered: {exc}") from exc
        except (OSError, UnicodeDecodeError) as exc:
            detail = getattr(exc, "strerror", None) or exc
            raise ProjectError(f"{recovery.name} could not be read: {detail}") from exc

        # Recovered work is unsaved by definition. Loading marks the document clean,
        # so touch it once to mark it dirty again and keep the save prompt honest.
        doc.name = doc.name

        self.replace_document(doc, recovery.original)
        self._session_id = recovery.session_id
        return OpenResult(document=doc, path=recovery.original or recovery.autosave,
                          warnings=tuple(warnings))

    # ------------------------------------------------------------------ saving --
    def default_save_path(self) -> Path:
        return PROJECTS_DIR / f"{safe_stem(self._doc.name)}{PROJECT_EXTENSION}"

    def save(self, path: Path | str | None = None) -> Path:
        """Save to path, or to the current file if path is None. Returns the saved path."""
        target = Path(path) if path is not None else self._path
        if target is None:
            raise ProjectError("This project has no file yet. Use Save As.")
        try:
            written = save_document(self._doc, target)
        except OSError as exc:
            raise ProjectError(f"Could not save {target.name}: {exc.strerror or exc}") from exc

        self._path = written
        self.pathChanged.emit(written)
        self.discard_autosave()
        self.saved.emit(str(written))
        return written

    def save_as(self, path: Path | str) -> Path:
        return self.save(path)

    # --------------------------------------------------------------- shutdown --
    def shutdown(self) -> None:
        """Stop autosave on exit. Keep the recovery copy only if there is unsaved work."""
        self._timer.stop()
        if not self._doc.is_dirty:
            self.discard_autosave()
