"""Entry point: `python -m icon_studio` or the `icon-studio` command."""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path

from . import __version__, config
from .logging_setup import setup_logging


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="icon-studio",
        description="Design and export app icons.",
        epilog=(
            "Extra arguments are passed to Qt, for example: "
            "-platform offscreen"
        ),
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )
    parser.add_argument(
        "--debug",
        action="store_true",
        help="show debug messages in the console",
    )
    parser.add_argument(
        "--log-file",
        type=Path,
        default=None,
        metavar="PATH",
        help=f"write logs here instead of {config.LOG_FILE}",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """Parse command-line options, set up logging, then start the app."""
    raw_args = list(sys.argv[1:] if argv is None else argv)
    args, qt_args = _build_parser().parse_known_args(raw_args)

    setup_logging(debug=args.debug, log_file=args.log_file)
    config.ensure_directories()

    # Imported after logging is ready, so import failures are recorded.
    from .app import run

    return run(argv=[sys.argv[0], *qt_args])


if __name__ == "__main__":
    raise SystemExit(main())
