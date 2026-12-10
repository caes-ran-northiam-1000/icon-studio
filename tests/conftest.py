"""Shared fixtures. Qt runs offscreen so the suite works on machines without a display."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

SRC = Path(__file__).resolve().parents[1] / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from icon_studio.model.document import IconDocument  # noqa: E402
from icon_studio.model.layer import BaseShape, Layer  # noqa: E402
from icon_studio.model.overlay import Overlay, OverlayKind  # noqa: E402
from icon_studio.model.style import Fill, Shape  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"
SNAPSHOTS = FIXTURES / "snapshots"


def pytest_addoption(parser):
    parser.addoption(
        "--update-snapshots",
        action="store_true",
        default=False,
        help="Overwrite reference PNGs with the current rendering.",
    )


@pytest.fixture(scope="session")
def qapp():
    """One QApplication for the whole session. Font and painter tests need it."""
    from PySide6.QtWidgets import QApplication

    app = QApplication.instance() or QApplication([])
    yield app


@pytest.fixture
def snapshot_dir():
    SNAPSHOTS.mkdir(parents=True, exist_ok=True)
    return SNAPSHOTS


@pytest.fixture
def update_snapshots(request):
    return request.config.getoption("--update-snapshots")


@pytest.fixture
def sample_layer():
    return Layer(
        name="Base",
        base=BaseShape(shape=Shape.ROUNDED, fill=Fill.linear("#5B8DEF", "#4338CA")),
    )


@pytest.fixture
def text_layer():
    return Layer(
        name="Letter",
        base=BaseShape(shape=Shape.CIRCLE, fill=Fill(color="#6D28D9")),
        overlay=Overlay(kind=OverlayKind.TEXT, text="A"),
    )


@pytest.fixture
def document(sample_layer):
    return IconDocument(name="Test icon", canvas_size=256, layers=[sample_layer])


@pytest.fixture
def tmp_settings(tmp_path):
    """A QSettings store that writes to a temporary file, never the user's real preferences."""
    from PySide6.QtCore import QSettings

    path = tmp_path / "test-settings.ini"
    return QSettings(str(path), QSettings.IniFormat)


@pytest.fixture
def tmp_user_dirs(tmp_path, monkeypatch):
    """Redirect every user-writable folder into tmp_path, so tests never touch real data."""
    import icon_studio.config as config

    folders = {
        "USER_DATA_DIR": tmp_path / "data",
        "USER_PRESET_DIR": tmp_path / "data" / "presets",
        "PROJECTS_DIR": tmp_path / "data" / "projects",
        "AUTOSAVE_DIR": tmp_path / "data" / "autosave",
        "LOG_DIR": tmp_path / "data" / "logs",
    }
    for name, path in folders.items():
        monkeypatch.setattr(config, name, path)
        path.mkdir(parents=True, exist_ok=True)
    return folders
