"""About dialog: version, credits for imported icons, and a shortcut to the data folder."""

from __future__ import annotations

from PySide6.QtCore import QUrl
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import (
    QDialog,
    QDialogButtonBox,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QTextBrowser,
    QVBoxLayout,
    QWidget,
)

from ... import __version__
from ...config import APP_NAME, USER_DATA_DIR
from ...library.iconify import ICONIFY_DIR, attribution_markdown


class AboutDialog(QDialog):
    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setWindowTitle(f"About {APP_NAME}")
        self.setMinimumSize(460, 440)

        title = QLabel(f"<h2 style='margin:0'>{APP_NAME}</h2>")
        version = QLabel(f"Version {__version__}")
        version.setStyleSheet("color: gray;")
        blurb = QLabel("Design and export app icons with layers, presets and SVG overlays.")
        blurb.setWordWrap(True)

        credits_title = QLabel("<b>Credits for imported icons</b>")
        credits = QTextBrowser()
        credits.setOpenExternalLinks(True)
        credits.setMarkdown(attribution_markdown(ICONIFY_DIR))

        folder_button = QPushButton("Open data folder")
        folder_button.clicked.connect(
            lambda *_: QDesktopServices.openUrl(QUrl.fromLocalFile(str(USER_DATA_DIR))))

        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Close)
        buttons.rejected.connect(self.reject)

        footer = QHBoxLayout()
        footer.addWidget(folder_button)
        footer.addStretch(1)
        footer.addWidget(buttons)

        layout = QVBoxLayout(self)
        layout.addWidget(title)
        layout.addWidget(version)
        layout.addWidget(blurb)
        layout.addSpacing(8)
        layout.addWidget(credits_title)
        layout.addWidget(credits, 1)
        layout.addLayout(footer)
