"""Build the app icon in every size each platform needs.

Outputs (under data/icons/):
    app_icon.png            512 px master, read by config.APP_ICON_PATH
    app_icon.ico            Windows: 16 to 256 px
    app_icon.icns           macOS: 16 to 1024 px
    sizes/icon_<n>.png      one PNG per size, for Linux desktop files and stores

The icon is drawn by the app's own renderer from the document in
--source, so the release icon and the in-app preview never drift apart.

Usage:
    python scripts/build_icons.py --source data/icons/app_icon.icstudio
    python scripts/build_icons.py --source icon.icstudio --only ico,icns
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from PySide6.QtWidgets import QApplication  # noqa: E402

from icon_studio.config import ICNS_SIZES, ICO_SIZES, PNG_EXPORT_SIZES  # noqa: E402
from icon_studio.core.exporter import ExportOptions, write_target  # noqa: E402
from icon_studio.model.export import ExportFormat, ExportTarget  # noqa: E402
from icon_studio.model.serialize import load_document  # noqa: E402

OUT_DIR = ROOT / "data" / "icons"
SIZES_DIR = OUT_DIR / "sizes"
DEFAULT_SOURCE = OUT_DIR / "app_icon.icstudio"
TARGETS = ("png", "ico", "icns", "sizes")


def _write(doc, fmt: ExportFormat, size: int | None, path: Path) -> Path:
    target = ExportTarget(path=path, fmt=fmt, size=size)
    return write_target(doc, target, path, ExportOptions())


def build(source: Path, only: set[str]) -> list[Path]:
    doc, warnings = load_document(source)
    for warning in warnings:
        print(f"warning: {warning}", file=sys.stderr)

    written: list[Path] = []
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    if "png" in only:
        written.append(_write(doc, ExportFormat.PNG, 512, OUT_DIR / "app_icon.png"))

    if "ico" in only:
        written.append(_write(doc, ExportFormat.ICO, max(ICO_SIZES),
                              OUT_DIR / "app_icon.ico"))

    if "icns" in only:
        written.append(_write(doc, ExportFormat.ICNS, max(ICNS_SIZES),
                              OUT_DIR / "app_icon.icns"))

    if "sizes" in only:
        SIZES_DIR.mkdir(parents=True, exist_ok=True)
        for size in sorted(set(PNG_EXPORT_SIZES)):
            written.append(_write(doc, ExportFormat.PNG, size,
                                  SIZES_DIR / f"icon_{size}.png"))
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE,
                        help="project file to draw from (.icstudio)")
    parser.add_argument("--only", default=",".join(TARGETS),
                        help=f"comma-separated subset of: {', '.join(TARGETS)}")
    args = parser.parse_args(argv)

    only = {part.strip() for part in args.only.split(",") if part.strip()}
    unknown = only - set(TARGETS)
    if unknown:
        parser.error(f"unknown target(s): {', '.join(sorted(unknown))}")
    if not args.source.is_file():
        parser.error(f"source project not found: {args.source}")

    app = QApplication.instance() or QApplication([])  # fonts and painters need Qt
    try:
        files = build(args.source, only)
    except Exception as exc:  # report any failure in one line
        print(f"error: {exc}", file=sys.stderr)
        return 1
    finally:
        app.quit()

    for path in files:
        print(f"wrote {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
