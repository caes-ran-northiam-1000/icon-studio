"""QApplication setup, theme and startup."""

from __future__ import annotations

import sys
from collections.abc import Sequence

from PySide6.QtGui import QIcon
from PySide6.QtWidgets import QApplication

from . import __version__, config
from .logging_setup import get_logger

log = get_logger("app")


def create_application(argv: Sequence[str] | None = None) -> QApplication:
    """Return the running QApplication, creating and configuring it if needed."""
    existing = QApplication.instance()
    if isinstance(existing, QApplication):
        return existing

    args = list(sys.argv if argv is None else argv)
    app = QApplication(args)

    app.setApplicationName(config.APP_NAME)
    app.setApplicationDisplayName(config.APP_NAME)
    app.setApplicationVersion(__version__)
    app.setOrganizationName(config.ORG_NAME)
    app.setOrganizationDomain(config.ORG_DOMAIN)

    # Fusion looks the same on every platform and respects palette changes.
    app.setStyle("Fusion")

    if config.APP_ICON_PATH.is_file():
        app.setWindowIcon(QIcon(str(config.APP_ICON_PATH)))
    else:
        log.debug("No app icon at %s", config.APP_ICON_PATH)

    return app


def _apply_theme(app: QApplication) -> None:
    """Apply the light or dark theme. Falls back to the default palette."""
    try:
        from .ui.theme import apply_theme
    except ImportError:
        log.warning("ui.theme is not available; using the default palette")
        return
    apply_theme(app)


def _on_quit() -> None:
    log.info("Icon Studio closed")


def run(argv: Sequence[str] | None = None) -> int:
    """Create the application, show the main window and run the event loop."""
    app = create_application(argv)

    try:
        from .ui.main_window import MainWindow
    except ImportError as exc:
        log.exception("Could not load the main window")
        print(
            f"Icon Studio cannot start: {exc}\n"
            "Check that src/icon_studio/ui/main_window.py exists and imports cleanly.",
            file=sys.stderr,
        )
        return 1

    _apply_theme(app)

    window = MainWindow()
    window.show()

    app.aboutToQuit.connect(_on_quit)
    log.info("Icon Studio %s started", __version__)
    return app.exec()
