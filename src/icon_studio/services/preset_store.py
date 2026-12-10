"""Save, rename, remove, edit, export and import user presets.

All user presets live in one pack file, USER_PRESET_DIR/my-presets.json, in the
same format as the built-in JSON packs. Every write is atomic and the shared
PresetLibrary reloads afterwards, so the UI sees changes immediately.

Safety: if the file contains entries that fail validation, the store backs it
up to my-presets.bak.json before rewriting, so a bad entry can't silently
cost the user their other presets.
"""

from __future__ import annotations

import dataclasses
import json
import logging
import shutil
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Final, Literal

from ..config import USER_PRESET_DIR
from ..model.document import IconDocument
from ..model.validate import Issue
from ..presets import PresetLibrary, default_library
from ..presets.loader import (
    MAX_NAME_LENGTH,
    Preset,
    PresetError,
    PresetPack,
    read_pack_file,
    slugify,
)
from ..presets.user import USER_CATEGORY, USER_PACK_ID, build_user_pack, preset_from_document
from .project_io import atomic_write_text

USER_PACK_FILE: Final = "my-presets.json"
BACKUP_SUFFIX: Final = ".bak.json"
EXPORT_TITLE: Final = "My Presets"
MAX_PRESETS: Final = 500

ConflictPolicy = Literal["replace", "keep_both", "skip"]
CONFLICT_CHOICES: Final = ("replace", "keep_both", "skip")

_log = logging.getLogger("icon_studio.services.preset_store")


def _clean_name(name: str) -> str:
    cleaned = (name or "").strip()[:MAX_NAME_LENGTH]
    if not cleaned:
        raise PresetError("A preset needs a name")
    return cleaned


def _with_name(preset: Preset, name: str) -> Preset:
    """Copy of a preset under a new name, with its id updated to match."""
    return dataclasses.replace(
        preset,
        id=f"{USER_PACK_ID}/{slugify(name)}",
        name=name,
        category=USER_CATEGORY,
        pack=USER_PACK_ID,
        source="user",
    )


def _free_name(preset: Preset, taken: set[str]) -> Preset:
    """Add (2), (3) and so on until the preset's id is unused."""
    number = 2
    while True:
        suffix = f" ({number})"
        base = preset.name[: MAX_NAME_LENGTH - len(suffix)]
        candidate = _with_name(preset, f"{base}{suffix}")
        if candidate.id not in taken:
            return candidate
        number += 1


@dataclass
class ImportReport:
    added: list[str] = field(default_factory=list)
    replaced: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)

    @property
    def changed_count(self) -> int:
        return len(self.added) + len(self.replaced)


class PresetStore:
    def __init__(
        self,
        folder: Path = USER_PRESET_DIR,
        library: PresetLibrary | None = None,
    ) -> None:
        self._folder = Path(folder)
        self._library = library if library is not None else default_library()

    # ----------------------------------------------------------------- location --
    @property
    def path(self) -> Path:
        return self._folder / USER_PACK_FILE

    @property
    def backup_path(self) -> Path:
        return self._folder / f"{Path(USER_PACK_FILE).stem}{BACKUP_SUFFIX}"

    # ------------------------------------------------------------------ reading --
    def load(self) -> tuple[list[Preset], list[Issue]]:
        """Read-only view for the UI. Problems are returned as issues, never raised."""
        if not self.path.is_file():
            return [], []
        try:
            pack, issues = read_pack_file(self.path, tag="user")
        except PresetError as exc:
            return [], [Issue(self.path.name, str(exc), "error")]
        return list(pack.presets), issues

    def get(self, preset_id: str) -> Preset | None:
        presets, _ = self.load()
        return next((p for p in presets if p.id == preset_id), None)

    def _read_for_write(self) -> list[Preset]:
        """Read the store before a change. Refuses to continue if the file is unreadable."""
        if not self.path.is_file():
            return []
        try:
            pack, issues = read_pack_file(self.path, tag="user")
        except PresetError as exc:
            raise PresetError(
                f"{USER_PACK_FILE} can't be read, so nothing was changed. {exc}"
            ) from exc

        if issues:
            shutil.copyfile(self.path, self.backup_path)
            _log.warning("Backed up %s to %s before rewriting; %d entries were invalid",
                         self.path.name, self.backup_path.name, len(issues))
        return list(pack.presets)

    # ------------------------------------------------------------------ writing --
    def _write(self, presets: Sequence[Preset]) -> None:
        if len(presets) > MAX_PRESETS:
            raise PresetError(f"You can keep at most {MAX_PRESETS} user presets")
        pack = build_user_pack(list(presets), title=USER_CATEGORY)
        text = json.dumps(pack.to_dict(), indent=2, ensure_ascii=False) + "\n"
        try:
            atomic_write_text(self.path, text)
        except OSError as exc:
            raise PresetError(f"Could not save presets: {exc.strerror or exc}") from exc

    def _refresh(self) -> None:
        self._library.reload()

    def save_from_document(
        self,
        doc: IconDocument,
        name: str,
        *,
        description: str = "",
        tags: Sequence[str] = (),
        replace: bool = True,
    ) -> Preset:
        """Save a document's layers as a preset. replace=False refuses to overwrite a name."""
        preset = preset_from_document(
            doc, _clean_name(name), description=description.strip(), tags=tuple(tags),
        )
        presets = self._read_for_write()
        if any(p.id == preset.id for p in presets):
            if not replace:
                raise PresetError(f"A preset named '{preset.name}' already exists")
            presets = [p for p in presets if p.id != preset.id]
        presets.append(preset)
        self._write(presets)
        self._refresh()
        return preset

    def rename(self, preset_id: str, new_name: str) -> Preset:
        presets = self._read_for_write()
        target = next((p for p in presets if p.id == preset_id), None)
        if target is None:
            raise PresetError("That preset no longer exists")

        renamed = _with_name(target, _clean_name(new_name))
        if renamed.id != target.id and any(p.id == renamed.id for p in presets):
            raise PresetError(f"A preset named '{renamed.name}' already exists")

        self._write([renamed if p.id == preset_id else p for p in presets])
        self._refresh()
        return renamed

    def update_details(
        self,
        preset_id: str,
        *,
        description: str | None = None,
        tags: Sequence[str] | None = None,
    ) -> Preset:
        presets = self._read_for_write()
        target = next((p for p in presets if p.id == preset_id), None)
        if target is None:
            raise PresetError("That preset no longer exists")

        updated = dataclasses.replace(
            target,
            description=target.description if description is None else description.strip(),
            tags=target.tags if tags is None
            else tuple(t.strip().lower() for t in tags if t.strip()),
        )
        self._write([updated if p.id == preset_id else p for p in presets])
        self._refresh()
        return updated

    def remove(self, preset_id: str) -> bool:
        presets = self._read_for_write()
        remaining = [p for p in presets if p.id != preset_id]
        if len(remaining) == len(presets):
            return False
        self._write(remaining)
        self._refresh()
        return True

    # ------------------------------------------------------------ export/import --
    def export_pack(
        self,
        destination: Path | str,
        preset_ids: Sequence[str] | None = None,
    ) -> Path:
        """Write selected presets (or all of them) to a shareable pack file."""
        presets, _ = self.load()
        wanted = set(preset_ids) if preset_ids is not None else None
        chosen = [p for p in presets if wanted is None or p.id in wanted]
        if not chosen:
            raise PresetError("There are no presets to export")

        pack = PresetPack(id=USER_PACK_ID, title=EXPORT_TITLE,
                          presets=tuple(chosen), source="user")
        target = Path(destination).expanduser()
        if target.suffix.lower() != ".json":
            target = target.with_suffix(".json")
        try:
            atomic_write_text(target, json.dumps(pack.to_dict(), indent=2,
                                                 ensure_ascii=False) + "\n")
        except OSError as exc:
            raise PresetError(f"Could not export: {exc.strerror or exc}") from exc
        return target

    def import_pack(
        self,
        source: Path | str,
        conflict: ConflictPolicy = "keep_both",
    ) -> ImportReport:
        """Merge presets from another pack file into the user store."""
        if conflict not in CONFLICT_CHOICES:
            raise ValueError(f"conflict must be one of {CONFLICT_CHOICES}")

        pack, issues = read_pack_file(Path(source), tag="user")
        current = self._read_for_write()
        report = ImportReport(issues=list(issues))

        for incoming in pack.presets:
            normalized = _with_name(incoming, incoming.name)
            taken = {p.id for p in current}

            if normalized.id in taken:
                if conflict == "skip":
                    report.skipped.append(normalized.name)
                    continue
                if conflict == "replace":
                    current = [normalized if p.id == normalized.id else p for p in current]
                    report.replaced.append(normalized.name)
                    continue
                normalized = _free_name(normalized, taken)

            current.append(normalized)
            report.added.append(normalized.name)

        self._write(current)
        self._refresh()
        return report
