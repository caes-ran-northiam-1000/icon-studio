"""Side effects behind clear interfaces: settings, recent items, projects and user presets.

The UI and app work through these classes. Tests can pass a fake QSettings
store, temporary folders and a separate PresetLibrary.

create_services() wires the pieces together once at startup, so the app
doesn't repeat the setup and can shut everything down cleanly.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from PySide6.QtCore import QSettings

from ..config import AUTOSAVE_DIR, USER_PRESET_DIR
from ..presets import PresetLibrary, default_library
from .preset_store import ImportReport, PresetStore
from .project_io import (
    OpenResult,
    ProjectError,
    ProjectService,
    Recovery,
    atomic_write_text,
    list_recoveries,
)
from .recent import RecentEntry, RecentItems, RecentKind
from .settings import Settings, default_settings

__all__ = [
    "ImportReport",
    "OpenResult",
    "ProjectError",
    "ProjectService",
    "Recovery",
    "RecentEntry",
    "RecentItems",
    "RecentKind",
    "Services",
    "Settings",
    "PresetStore",
    "atomic_write_text",
    "create_services",
    "default_settings",
    "list_recoveries",
]


@dataclass
class Services:
    settings: Settings
    recent: RecentItems
    projects: ProjectService
    presets: PresetStore

    def shutdown(self) -> None:
        """Call once on exit, after the last window closes."""
        self.projects.shutdown()
        self.settings.sync()


def _wire(settings: Settings, projects: ProjectService) -> None:
    """Apply autosave preferences now, and again whenever they change."""

    def on_change(key: str, value: object) -> None:
        if key == "general/autosave_minutes":
            projects.set_interval_ms(settings.autosave_interval_ms)
        elif key == "general/autosave":
            if value:
                projects.start_autosave()
            else:
                projects.stop_autosave()

    settings.changed.connect(on_change)
    if settings.get("general/autosave"):
        projects.start_autosave()


def create_services(
    *,
    settings_store: QSettings | None = None,
    library: PresetLibrary | None = None,
    autosave_dir: Path | None = None,
    preset_dir: Path | None = None,
) -> Services:
    """Build every service with the app's real locations, or with overrides for tests."""
    settings = Settings(settings_store) if settings_store is not None else default_settings()
    recent = RecentItems(settings)
    projects = ProjectService(
        autosave_dir=autosave_dir or AUTOSAVE_DIR,
        interval_ms=settings.autosave_interval_ms,
    )
    presets = PresetStore(
        folder=preset_dir or USER_PRESET_DIR,
        library=library if library is not None else default_library(),
    )
    _wire(settings, projects)
    return Services(settings=settings, recent=recent, projects=projects, presets=presets)
