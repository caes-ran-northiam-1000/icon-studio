"""Output file names: collision handling and folder checks.

model/export.py decides which files a job should produce. This module decides
where each one actually goes once existing files and other targets in the same
batch are taken into account. Collisions inside a batch matter: a template like
"{name}" with several sizes gives every size the same file name.
"""

from __future__ import annotations

import tempfile
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from ..model.export import ConflictPolicy, ExportTarget


@dataclass(frozen=True)
class Resolved:
    """A target after conflicts are handled. path is None when the file is skipped."""

    target: ExportTarget
    path: Path | None
    reason: str   # new | overwrite | renamed | skipped | replaces-batch-entry


def _key(path: Path) -> str:
    """Case-folded path, so Icon.png and icon.png count as the same file on macOS and Windows."""
    return str(path).casefold()


def _taken(path: Path, claimed: set[str]) -> bool:
    return path.exists() or _key(path) in claimed


def unique_path(path: Path, claimed: set[str] | None = None) -> Path:
    """Return path, or the first free name with _2, _3 and so on added to the stem."""
    claimed = claimed or set()
    if not _taken(path, claimed):
        return path
    n = 2
    while True:
        candidate = path.with_name(f"{path.stem}_{n}{path.suffix}")
        if not _taken(candidate, claimed):
            return candidate
        n += 1


def resolve_plan(targets: Sequence[ExportTarget], policy: ConflictPolicy) -> list[Resolved]:
    """Decide the final path for every target, in order.

    Existing files and earlier targets in the same batch both count as conflicts.
    """
    claimed: set[str] = set()
    resolved: list[Resolved] = []

    for target in targets:
        on_disk = target.path.exists()
        in_batch = _key(target.path) in claimed

        if not on_disk and not in_batch:
            chosen, reason = target.path, "new"
        elif policy is ConflictPolicy.OVERWRITE:
            chosen = target.path
            reason = "overwrite" if on_disk else "replaces-batch-entry"
        elif policy is ConflictPolicy.SKIP:
            chosen, reason = None, "skipped"
        else:  # RENAME
            chosen = unique_path(target.path, claimed)
            reason = "renamed"

        if chosen is not None:
            claimed.add(_key(chosen))
        resolved.append(Resolved(target, chosen, reason))

    return resolved


def check_folder(folder: Path) -> str | None:
    """Return None if folder exists (or can be created) and is writable, otherwise a message."""
    try:
        folder.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return f"Cannot create folder {folder}: {exc.strerror or exc}"

    if not folder.is_dir():
        return f"{folder} is not a folder"

    try:
        with tempfile.NamedTemporaryFile(dir=folder, prefix=".write-test-"):
            pass
    except OSError as exc:
        return f"Cannot write to {folder}: {exc.strerror or exc}"
    return None
