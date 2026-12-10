"""Light and dark palettes, and the application stylesheet.

Widgets read colours through current_palette() when they paint, so switching
themes only needs a repaint. apply_theme() sets the QPalette and the global
stylesheet once, at startup or when the user changes the preference.

"system" follows the operating system's window colour. The first detection is
remembered, so repeated calls don't read our own palette back as the system's.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Literal

from PySide6.QtGui import QColor, QPalette
from PySide6.QtWidgets import QApplication

ThemeName = Literal["system", "light", "dark"]
THEME_NAMES: Final = ("system", "light", "dark")
_DARK_THRESHOLD: Final = 128


@dataclass(frozen=True)
class Palette:
    name: str
    window: str
    surface: str
    surface_alt: str
    border: str
    border_strong: str
    text: str
    muted: str
    accent: str
    accent_text: str
    hover: str
    pressed: str
    selection: str
    danger: str
    track: str
    canvas: str

    def qcolor(self, field: str) -> QColor:
        return QColor(getattr(self, field))


LIGHT: Final = Palette(
    name="light",
    window="#F7F9FD",
    surface="#FFFFFF",
    surface_alt="#EAF0FD",
    border="#D5DDEE",
    border_strong="#B8C4DA",
    text="#2D3446",
    muted="#6E7890",
    accent="#4F6FA3",
    accent_text="#FFFFFF",
    hover="#EEF2FA",
    pressed="#E2E8F5",
    selection="#C9D6EA",
    danger="#DC2626",
    track="#DCE3F1",
    canvas="#F1F5F9",
)

DARK: Final = Palette(
    name="dark",
    window="#111620",
    surface="#222A3A",
    surface_alt="#1B2230",
    border="#303A4E",
    border_strong="#465169",
    text="#E6EAF2",
    muted="#8C96AB",
    accent="#7C9BDB",
    accent_text="#111620",
    hover="#2C3649",
    pressed="#343F57",
    selection="#3A4A6B",
    danger="#F87171",
    track="#2F3A50",
    canvas="#1A202C",
)

_current: Palette = LIGHT
_system_is_dark: bool | None = None


def current_palette() -> Palette:
    """The palette in use. Widgets call this inside paintEvent."""
    return _current


def _detect_system_dark(app: QApplication) -> bool:
    global _system_is_dark
    if _system_is_dark is None:
        window = app.palette().color(QPalette.ColorRole.Window)
        _system_is_dark = window.lightness() < _DARK_THRESHOLD
    return _system_is_dark


def resolve(mode: str, app: QApplication) -> Palette:
    if mode == "light":
        return LIGHT
    if mode == "dark":
        return DARK
    if mode == "system":
        return DARK if _detect_system_dark(app) else LIGHT
    raise ValueError(f"Unknown theme {mode!r}; choose one of {THEME_NAMES}")


def _build_qpalette(p: Palette) -> QPalette:
    pal = QPalette()
    role = QPalette.ColorRole
    pal.setColor(role.Window, p.qcolor("window"))
    pal.setColor(role.Base, p.qcolor("surface"))
    pal.setColor(role.AlternateBase, p.qcolor("surface_alt"))
    pal.setColor(role.Text, p.qcolor("text"))
    pal.setColor(role.WindowText, p.qcolor("text"))
    pal.setColor(role.ButtonText, p.qcolor("text"))
    pal.setColor(role.Button, p.qcolor("surface"))
    pal.setColor(role.Highlight, p.qcolor("selection"))
    pal.setColor(role.HighlightedText, p.qcolor("text"))
    pal.setColor(role.ToolTipBase, p.qcolor("surface"))
    pal.setColor(role.ToolTipText, p.qcolor("text"))
    pal.setColor(role.PlaceholderText, p.qcolor("muted"))
    return pal


def build_stylesheet(p: Palette) -> str:
    return f"""
QToolTip {{
    background: {p.surface}; color: {p.text};
    border: 1px solid {p.border}; border-radius: 6px; padding: 4px 6px;
}}
QGroupBox {{
    background: {p.surface}; color: {p.muted};
    border: 1px solid {p.border}; border-radius: 10px;
    margin-top: 14px; padding: 10px 8px 8px 8px; font-weight: 600;
}}
QGroupBox::title {{ subcontrol-origin: margin; left: 10px; padding: 0 4px; }}
QPushButton {{
    background: {p.surface}; color: {p.text};
    border: 1px solid {p.border}; border-radius: 8px; padding: 6px 12px;
}}
QPushButton:hover {{ background: {p.hover}; }}
QPushButton:pressed {{ background: {p.pressed}; }}
QPushButton:disabled {{ color: {p.muted}; }}
QPushButton:default {{
    background: {p.accent}; color: {p.accent_text}; border-color: {p.accent};
}}
QToolButton {{ background: transparent; border: none; border-radius: 8px; padding: 4px; }}
QToolButton:hover {{ background: {p.hover}; }}
QLineEdit, QPlainTextEdit, QSpinBox, QDoubleSpinBox, QComboBox {{
    background: {p.surface}; color: {p.text};
    border: 1px solid {p.border}; border-radius: 8px; padding: 5px 8px;
    selection-background-color: {p.selection};
}}
QLineEdit:focus, QPlainTextEdit:focus, QSpinBox:focus,
QDoubleSpinBox:focus, QComboBox:focus {{ border-color: {p.accent}; }}
QComboBox::drop-down {{ border: none; width: 22px; }}
QComboBox QAbstractItemView {{
    background: {p.surface}; color: {p.text};
    border: 1px solid {p.border}; selection-background-color: {p.selection}; outline: 0;
}}
QSlider::groove:horizontal {{ height: 4px; background: {p.track}; border-radius: 2px; }}
QSlider::sub-page:horizontal {{ background: {p.accent}; border-radius: 2px; }}
QSlider::handle:horizontal {{
    background: {p.surface}; border: 2px solid {p.accent};
    width: 12px; height: 12px; margin: -6px 0; border-radius: 7px;
}}
QListWidget {{
    background: {p.surface}; color: {p.text};
    border: 1px solid {p.border}; border-radius: 10px; outline: 0;
}}
QListWidget::item {{ border-radius: 6px; }}
QListWidget::item:hover {{ background: {p.hover}; }}
QListWidget::item:selected {{ background: {p.selection}; color: {p.text}; }}
QScrollBar:vertical {{ background: transparent; width: 10px; margin: 4px 2px; }}
QScrollBar::handle:vertical {{ background: {p.muted}; min-height: 40px; border-radius: 3px; }}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical,
QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {{
    background: transparent; height: 0px;
}}
"""


def apply_theme(app: QApplication, mode: str = "system") -> Palette:
    """Set the palette and stylesheet for the whole application. Returns the palette used."""
    global _current
    _current = resolve(mode, app)
    app.setPalette(_build_qpalette(_current))
    app.setStyleSheet(build_stylesheet(_current))
    return _current
