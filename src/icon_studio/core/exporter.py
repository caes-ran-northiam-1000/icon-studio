"""Writes icon files: PNG, SVG, ICO and ICNS.

Each file is written to a temporary name and then moved into place, so an
interrupted export never leaves a half-written icon behind.

ICO and ICNS are written one size per file, as the ExportJob plan describes.
Both are embedded-PNG formats, so no third-party imaging library is needed.

Exporting uses QPainter and fonts, so a QGuiApplication must exist first.
"""

from __future__ import annotations

import logging
import os
import struct
import tempfile
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Final

from PySide6.QtCore import QBuffer, QIODevice, QRectF, QSize, Qt
from PySide6.QtGui import QImage, QPainter
from PySide6.QtSvg import QSvgGenerator

from ..model.document import IconDocument
from ..model.export import ExportFormat, ExportJob, ExportTarget
from . import naming
from .paint import rgb_hex, to_qcolor
from .renderer import RenderOptions, render_document

_log = logging.getLogger("icon_studio.core.exporter")

ICNS_TYPES: Final[dict[int, bytes]] = {
    16: b"icp4",
    32: b"icp5",
    64: b"icp6",
    128: b"ic07",
    256: b"ic08",
    512: b"ic09",
    1024: b"ic10",
}


@dataclass(frozen=True)
class ExportOptions:
    asset_dir: Path | None = None
    # Set to a hex color to fill the background, for stores that reject transparency.
    opaque_background: str | None = None

    def render_options(self) -> RenderOptions:
        return RenderOptions(asset_dir=self.asset_dir)


@dataclass
class ExportReport:
    written: list[Path] = field(default_factory=list)
    skipped: list[Path] = field(default_factory=list)
    failed: list[tuple[Path, str]] = field(default_factory=list)
    cancelled: bool = False

    @property
    def ok(self) -> bool:
        return not self.failed and not self.cancelled


ProgressCallback = Callable[[int, int], None]
CancelCheck = Callable[[], bool]


# ------------------------------------------------------------------ helpers --
def _write_bytes(path: Path, data: bytes) -> None:
    """Write data to a temporary file in the same folder, then move it into place."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=".part")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, path)
    except BaseException:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def _png_bytes(image: QImage) -> bytes:
    buffer = QBuffer()
    buffer.open(QIODevice.WriteOnly)
    if not image.save(buffer, "PNG"):
        raise OSError("PNG encoding failed")
    return bytes(buffer.data())


def build_ico(png: bytes, size: int) -> bytes:
    """Wrap one PNG in an ICO container. Sizes of 256 are stored as 0, as the format requires."""
    if not 1 <= size <= 256:
        raise ValueError(f"ICO entries must be 1 to 256 px, got {size}")
    dim = 0 if size == 256 else size
    header = struct.pack("<HHH", 0, 1, 1)
    entry = struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(png), 6 + 16)
    return header + entry + png


def build_icns(png: bytes, size: int) -> bytes:
    """Wrap one PNG in an ICNS container using the modern PNG chunk type for its size."""
    if size not in ICNS_TYPES:
        raise ValueError(f"ICNS does not support {size} px")
    chunk = ICNS_TYPES[size] + struct.pack(">I", 8 + len(png)) + png
    return b"icns" + struct.pack(">I", 8 + len(chunk)) + chunk


# ------------------------------------------------------------------ renderers --
def render_image(doc: IconDocument, size: int, opts: ExportOptions | None = None) -> QImage:
    """Render the document into a square ARGB image of the given size."""
    opts = opts or ExportOptions()
    image = QImage(size, size, QImage.Format_ARGB32_Premultiplied)
    image.fill(Qt.transparent)

    painter = QPainter(image)
    painter.setRenderHints(
        QPainter.Antialiasing | QPainter.SmoothPixmapTransform | QPainter.TextAntialiasing
    )
    rect = QRectF(0, 0, size, size)
    if opts.opaque_background:
        painter.fillRect(rect, to_qcolor(opts.opaque_background))
    render_document(doc, painter, rect, opts.render_options())
    painter.end()
    return image


def _write_svg(doc: IconDocument, path: Path, opts: ExportOptions) -> None:
    """SVG is vector, so the drawing size is the canvas size, not a target size."""
    canvas = doc.canvas_size
    tmp = path.with_name(f".tmp-{path.name}")
    generator = QSvgGenerator()
    generator.setFileName(str(tmp))
    generator.setSize(QSize(canvas, canvas))
    generator.setViewBox(QRectF(0, 0, canvas, canvas))
    generator.setTitle(doc.name)
    generator.setDescription("Exported by Icon Studio")
    generator.setResolution(96)

    painter = QPainter(generator)
    painter.setRenderHints(QPainter.Antialiasing | QPainter.SmoothPixmapTransform)
    rect = QRectF(0, 0, canvas, canvas)
    if opts.opaque_background:
        painter.fillRect(rect, to_qcolor(opts.opaque_background))
    render_document(doc, painter, rect, opts.render_options())
    painter.end()

    os.replace(tmp, path)


def write_target(doc: IconDocument, target: ExportTarget, path: Path,
                 opts: ExportOptions | None = None) -> Path:
    """Write one planned target to path. Returns the path written."""
    opts = opts or ExportOptions()

    if target.fmt is ExportFormat.SVG:
        path.parent.mkdir(parents=True, exist_ok=True)
        _write_svg(doc, path, opts)
        return path

    if target.size is None:
        raise ValueError(f"{target.fmt.value} target has no size")

    png = _png_bytes(render_image(doc, target.size, opts))

    if target.fmt is ExportFormat.PNG:
        data = png
    elif target.fmt is ExportFormat.ICO:
        data = build_ico(png, target.size)
    elif target.fmt is ExportFormat.ICNS:
        data = build_icns(png, target.size)
    else:
        raise ValueError(f"Unsupported format: {target.fmt!r}")

    _write_bytes(path, data)
    return path


# ------------------------------------------------------------------ job runner --
def export_job(
    doc: IconDocument,
    job: ExportJob,
    opts: ExportOptions | None = None,
    progress: ProgressCallback | None = None,
    cancelled: CancelCheck | None = None,
) -> ExportReport:
    """Run an ExportJob and return a report. Raises ValueError or OSError before writing if the job can't run.

    Per-file failures are collected in the report, so one bad file doesn't
    stop the rest of the batch.
    """
    problems = job.problems()
    if problems:
        raise ValueError(" ".join(problems))

    folder_error = naming.check_folder(job.folder)
    if folder_error:
        raise OSError(folder_error)

    opts = opts or ExportOptions()
    resolved = naming.resolve_plan(job.plan(), job.on_conflict)
    report = ExportReport()
    total = len(resolved)

    for index, item in enumerate(resolved, start=1):
        if cancelled is not None and cancelled():
            report.cancelled = True
            break

        if item.path is None:
            report.skipped.append(item.target.path)
            if progress:
                progress(index, total)
            continue

        try:
            written = write_target(doc, item.target, item.path, opts)
            report.written.append(written)
        except Exception as exc:  # one failed file must not stop the batch
            _log.exception("Export failed for %s", item.path)
            report.failed.append((item.path, str(exc)))

        if progress:
            progress(index, total)

    _log.info(
        "Export finished: %d written, %d skipped, %d failed",
        len(report.written), len(report.skipped), len(report.failed),
    )
    return report
