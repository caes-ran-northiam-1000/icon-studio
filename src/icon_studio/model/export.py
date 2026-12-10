"""Export plans: which formats, sizes and file names to produce.

ExportJob is pure planning. It works out target paths and checks options but
writes nothing. core/exporter.py does the writing, and core/naming.py handles
name collisions using the ConflictPolicy chosen here.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Final

from ..config import (
    ICNS_SIZES,
    ICO_SIZES,
    MAX_CANVAS_SIZE,
    MIN_CANVAS_SIZE,
    PNG_EXPORT_SIZES,
)
from .style import coerce_enum

_UNSAFE_RE: Final = re.compile(r"[^\w \-]+")
_RESERVED_NAMES: Final = frozenset(
    {"con", "prn", "aux", "nul"}
    | {f"com{i}" for i in range(1, 10)}
    | {f"lpt{i}" for i in range(1, 10)}
)


class ExportFormat(str, Enum):
    PNG = "png"
    SVG = "svg"
    ICO = "ico"
    ICNS = "icns"

    @property
    def extension(self) -> str:
        return f".{self.value}"

    @property
    def is_vector(self) -> bool:
        return self is ExportFormat.SVG


class ConflictPolicy(str, Enum):
    """What to do when a target file already exists."""

    RENAME = "rename"        # write icon_2.png next to icon.png
    OVERWRITE = "overwrite"  # replace the existing file
    SKIP = "skip"            # leave the existing file alone


def safe_stem(name: str, fallback: str = "icon") -> str:
    """Make a string safe to use as a file name on Windows, macOS and Linux.

    Keeps letters (including non-Latin scripts), digits, spaces, hyphens and
    underscores. Replaces everything else with an underscore.
    """
    cleaned = _UNSAFE_RE.sub("_", name or "").strip(" ._")
    cleaned = re.sub(r"_{2,}", "_", cleaned)
    if not cleaned:
        return fallback
    if cleaned.lower() in _RESERVED_NAMES:
        cleaned += "_icon"
    return cleaned[:120]


def supported_sizes(fmt: ExportFormat) -> tuple[int, ...]:
    """Sizes to offer in the UI for a format. Vector formats have none."""
    if fmt is ExportFormat.PNG:
        return PNG_EXPORT_SIZES
    if fmt is ExportFormat.ICO:
        return ICO_SIZES
    if fmt is ExportFormat.ICNS:
        return ICNS_SIZES
    return ()


def size_is_valid(fmt: ExportFormat, size: int | None) -> bool:
    """True if this size is allowed for this format."""
    if fmt.is_vector:
        return size is None
    if size is None:
        return False
    if fmt is ExportFormat.PNG:
        return MIN_CANVAS_SIZE <= size <= MAX_CANVAS_SIZE
    return size in supported_sizes(fmt)


@dataclass(frozen=True)
class ExportTarget:
    """One file to write. size is None for vector formats."""

    path: Path
    fmt: ExportFormat
    size: int | None


@dataclass
class ExportJob:
    folder: Path | str
    base_name: str = "icon"
    formats: list[ExportFormat] = field(default_factory=lambda: [ExportFormat.PNG])
    sizes: list[int] = field(default_factory=lambda: [512])
    name_template: str = "{name}_{size}"   # placeholders: {name}, {size}
    on_conflict: ConflictPolicy = ConflictPolicy.RENAME

    def __post_init__(self) -> None:
        self.folder = Path(self.folder).expanduser()
        self.base_name = safe_stem(self.base_name)
        self.formats = list(dict.fromkeys(coerce_enum(ExportFormat, f) for f in self.formats))
        self.sizes = sorted({int(s) for s in self.sizes})
        self.on_conflict = coerce_enum(ConflictPolicy, self.on_conflict)

    def problems(self) -> list[str]:
        """Human-readable reasons this job can't run. Empty means it's ready."""
        issues: list[str] = []
        if not self.formats:
            issues.append("Choose at least one format.")
        needs_sizes = any(not f.is_vector for f in self.formats)
        if needs_sizes and not self.sizes:
            issues.append("Choose at least one size.")
        if not self.name_template.strip():
            issues.append("The file name template is empty.")
        else:
            try:
                self.name_template.format(name="x", size=1)
            except (KeyError, IndexError, ValueError) as exc:
                issues.append(f"File name template problem: {exc}")
        for fmt in self.formats:
            if fmt.is_vector:
                continue
            bad = [s for s in self.sizes if not size_is_valid(fmt, s)]
            if bad:
                issues.append(f"{fmt.name} does not support sizes {bad}.")
        return issues

    def plan(self) -> list[ExportTarget]:
        """Return every file this job would write, in order. Raises ValueError if invalid."""
        problems = self.problems()
        if problems:
            raise ValueError(" ".join(problems))

        targets: list[ExportTarget] = []
        for fmt in self.formats:
            if fmt.is_vector:
                stem = self._stem(None)
                targets.append(ExportTarget(self.folder / f"{stem}{fmt.extension}", fmt, None))
                continue
            for size in self.sizes:
                stem = self._stem(size)
                targets.append(ExportTarget(self.folder / f"{stem}{fmt.extension}", fmt, size))
        return targets

    def _stem(self, size: int | None) -> str:
        text = self.name_template.format(name=self.base_name, size="" if size is None else size)
        return safe_stem(text.rstrip("_- "))
