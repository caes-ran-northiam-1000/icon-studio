"""Preferences backed by QSettings, with typed keys, validation and change signals.

Every preference is declared once in SCHEMA. get() returns a value of the
declared type and falls back to the default when a stored value is missing or
invalid, so a damaged settings file never stops the app from starting. set()
validates before writing and emits `changed` only when the value really moved.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Final

from PySide6.QtCore import QByteArray, QObject, QSettings, Signal

from ..config import (
    APP_NAME,
    MAX_RECENT_ITEMS,
    ORG_NAME,
    UNDO_LIMIT,
    default_export_dir,
)

THEMES: Final = ("system", "light", "dark")
CONFLICT_POLICIES: Final = ("rename", "overwrite", "skip")
EXPORT_FORMATS: Final = ("png", "svg", "ico", "icns")
AUTOSAVE_MINUTES_MIN: Final = 1
AUTOSAVE_MINUTES_MAX: Final = 60

_log = logging.getLogger("icon_studio.services.settings")


@dataclass(frozen=True)
class Key:
    """Declaration of one preference: its default type, range and allowed values."""

    default: Any
    minimum: float | None = None
    maximum: float | None = None
    choices: tuple[str, ...] | None = None
    doc: str = ""

    def coerce(self, value: Any) -> Any:
        """Convert a stored or user-supplied value to this key's type. Raises ValueError."""
        if isinstance(self.default, bool):
            if isinstance(value, str):
                return value.strip().lower() in ("1", "true", "yes", "on")
            return bool(value)

        if isinstance(self.default, int):
            return int(self._bounded(int(float(value))))

        if isinstance(self.default, float):
            return float(self._bounded(float(value)))

        text = str(value)
        if self.choices is not None and text not in self.choices:
            raise ValueError(f"{text!r} is not one of {', '.join(self.choices)}")
        return text

    def _bounded(self, number: float) -> float:
        if self.minimum is not None and number < self.minimum:
            raise ValueError(f"{number} is below the minimum {self.minimum}")
        if self.maximum is not None and number > self.maximum:
            raise ValueError(f"{number} is above the maximum {self.maximum}")
        return number


SCHEMA: Final[dict[str, Key]] = {
    # general
    "general/theme": Key("system", choices=THEMES, doc="Light, dark, or follow the system."),
    "general/undo_limit": Key(UNDO_LIMIT, minimum=10, maximum=1000,
                              doc="Maximum undo steps kept in memory."),
    "general/autosave": Key(True, doc="Write recovery copies while editing."),
    "general/autosave_minutes": Key(2, minimum=AUTOSAVE_MINUTES_MIN,
                                    maximum=AUTOSAVE_MINUTES_MAX),
    "general/restore_on_start": Key(True, doc="Offer to recover unsaved work at startup."),
    # export
    "export/folder": Key(str(default_export_dir()), doc="Last folder used for export."),
    "export/format": Key("png", choices=EXPORT_FORMATS),
    "export/size": Key(512, minimum=16, maximum=2048),
    "export/conflict": Key("rename", choices=CONFLICT_POLICIES),
    "export/opaque_background": Key(False, doc="Fill the background for stores that reject alpha."),
    "export/background_color": Key("#FFFFFF"),
    # view
    "view/checkerboard": Key(True, doc="Show a transparency checkerboard behind the icon."),
    "view/grid": Key(False, doc="Show the pixel grid on the preview."),
    "view/safe_area": Key(True, doc="Show the padding guide on the preview."),
    "view/zoom": Key(1.0, minimum=0.25, maximum=4.0),
    "view/preview_background": Key("#F1F5F9"),
    # recent
    "recent/limit": Key(MAX_RECENT_ITEMS, minimum=1, maximum=50,
                        doc="Entries kept per recent list."),
}


class Settings(QObject):
    """Typed access to preferences. Emits changed(key, new_value) after a real change."""

    changed = Signal(str, object)

    def __init__(self, store: QSettings | None = None, parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._store = store if store is not None else QSettings(ORG_NAME, APP_NAME)

    # ------------------------------------------------------------ typed access --
    @staticmethod
    def spec(key: str) -> Key:
        try:
            return SCHEMA[key]
        except KeyError as exc:
            raise KeyError(f"Unknown setting: {key}") from exc

    def get(self, key: str) -> Any:
        spec = self.spec(key)
        stored = self._store.value(key, None)
        if stored is None:
            return spec.default
        try:
            return spec.coerce(stored)
        except (TypeError, ValueError):
            _log.warning("Invalid stored value for %s, using the default", key)
            return spec.default

    def set(self, key: str, value: Any) -> Any:
        """Validate and store a value. Raises ValueError if it's out of range or the wrong type."""
        spec = self.spec(key)
        new = spec.coerce(value)
        old = self.get(key)
        self._store.setValue(key, new)
        if old != new:
            self.changed.emit(key, new)
        return new

    def reset(self, key: str) -> None:
        old = self.get(key)
        self._store.remove(key)
        new = self.get(key)
        if old != new:
            self.changed.emit(key, new)

    def reset_all(self) -> None:
        for key in SCHEMA:
            self.reset(key)

    def keys(self) -> list[str]:
        return list(SCHEMA)

    # ------------------------------------------------------------- derived values --
    @property
    def autosave_interval_ms(self) -> int:
        return int(self.get("general/autosave_minutes")) * 60_000

    # --------------------------------------------------------------- raw storage --
    def raw_text(self, key: str, default: str = "") -> str:
        """Read free-form text that isn't in SCHEMA, such as JSON lists."""
        value = self._store.value(key, default)
        return value if isinstance(value, str) else default

    def set_raw_text(self, key: str, text: str) -> None:
        self._store.setValue(key, text)

    def get_bytes(self, key: str) -> QByteArray | None:
        """Read binary state, such as window geometry."""
        value = self._store.value(key, None)
        if isinstance(value, QByteArray):
            return value
        if isinstance(value, (bytes, bytearray)):
            return QByteArray(bytes(value))
        return None

    def set_bytes(self, key: str, data: QByteArray) -> None:
        self._store.setValue(key, data)

    def sync(self) -> None:
        self._store.sync()


_default: Settings | None = None


def default_settings() -> Settings:
    """Shared settings object for the app, created on first use."""
    global _default
    if _default is None:
        _default = Settings()
    return _default
