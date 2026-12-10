"""Log file and console handlers, plus a hook for uncaught exceptions."""

from __future__ import annotations

import logging
import logging.handlers
import sys
from collections.abc import Callable
from pathlib import Path
from types import TracebackType
from typing import Optional, Type

from . import config

LOGGER_NAME = "icon_studio"
LOG_FORMAT = "%(asctime)s %(levelname)-8s %(name)s: %(message)s"
DATE_FORMAT = "%Y-%m-%d %H:%M:%S"

_console_handler: Optional[logging.Handler] = None
_original_excepthook: Optional[Callable[..., object]] = None
_configured = False


def get_logger(name: str = "") -> logging.Logger:
    """Return a child logger, for example get_logger("export") -> icon_studio.export."""
    return logging.getLogger(f"{LOGGER_NAME}.{name}" if name else LOGGER_NAME)


def set_debug(enabled: bool) -> None:
    """Show DEBUG messages in the console when enabled, WARNING and up otherwise."""
    if _console_handler is not None:
        _console_handler.setLevel(logging.DEBUG if enabled else logging.WARNING)


def setup_logging(
    *,
    debug: bool = False,
    console: bool = True,
    log_file: Path | str | None = None,
) -> Path | None:
    """Configure the icon_studio logger. Safe to call more than once.

    Returns the log file path, or None if the file could not be opened.
    """
    global _console_handler, _original_excepthook, _configured

    path = Path(log_file) if log_file else config.LOG_FILE

    if _configured:
        set_debug(debug)
        return path

    logger = logging.getLogger(LOGGER_NAME)
    logger.setLevel(logging.DEBUG)
    logger.propagate = False

    formatter = logging.Formatter(LOG_FORMAT, DATE_FORMAT)

    opened_path: Path | None = None
    file_error: OSError | None = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        file_handler = logging.handlers.RotatingFileHandler(
            path,
            maxBytes=config.LOG_MAX_BYTES,
            backupCount=config.LOG_BACKUP_COUNT,
            encoding="utf-8",
        )
        file_handler.setLevel(logging.DEBUG)
        file_handler.setFormatter(formatter)
        logger.addHandler(file_handler)
        opened_path = path
    except OSError as exc:
        file_error = exc

    if console:
        _console_handler = logging.StreamHandler(sys.stderr)
        _console_handler.setFormatter(formatter)
        logger.addHandler(_console_handler)
        set_debug(debug)

    _original_excepthook = sys.excepthook
    sys.excepthook = _log_uncaught
    _configured = True

    if file_error is not None:
        logger.warning("Could not open log file %s: %s", path, file_error)
    elif opened_path is not None:
        logger.info("Logging to %s", opened_path)
    return opened_path


def _log_uncaught(
    exc_type: Type[BaseException],
    exc: BaseException,
    tb: TracebackType | None,
) -> None:
    """Record unhandled exceptions, including those raised inside Qt slots."""
    if issubclass(exc_type, KeyboardInterrupt):
        if _original_excepthook is not None:
            _original_excepthook(exc_type, exc, tb)
        return

    get_logger("uncaught").critical(
        "Uncaught exception", exc_info=(exc_type, exc, tb)
    )

    # The console handler already printed the traceback, so only fall back
    # to the default hook when there is no console output.
    if _console_handler is None and _original_excepthook is not None:
        _original_excepthook(exc_type, exc, tb)
