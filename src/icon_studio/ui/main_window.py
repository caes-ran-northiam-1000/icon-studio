"""Main window: canvas in the centre, option panels on the left, menus, toolbar and status bar.

MainWindow wires the pieces together: the document listeners, undo, panels, the
preview and the services. Every document swap (New, Open, Recover) goes through
_attach(), so nothing keeps pointing at the old document.
"""

from __future__ import annotations

from collections.abc import Callable
from functools import partial
from pathlib import Path
from typing import Final

from PySide6.QtCore import Qt, QSize
from PySide6.QtGui import QAction, QCloseEvent, QKeySequence
from PySide6.QtWidgets import (
    QApplication,
    QDockWidget,
    QFileDialog,
    QLabel,
    QMainWindow,
    QMenu,
    QMessageBox,
    QTabWidget,
    QToolBar,
    QWidget,
)

from ..config import APP_NAME, PROJECT_EXTENSION, PROJECTS_DIR
from ..core.undo import UndoStack
from ..model.document import Change, IconDocument
from ..presets import default_library
from ..services import Services, create_services
from ..services.project_io import ProjectError
from ..services.recent import RecentKind
from .canvas import PreviewWidget
from .dialogs import AboutDialog, BatchExportDialog, PreferencesDialog
from .icons import make_icon
from .panels import PanelBase, PanelContext
from .panels.base_panel import BasePanel
from .panels.export_panel import ExportPanel
from .panels.layers_panel import LayersPanel
from .panels.overlay_panel import OverlayPanel
from .panels.presets_panel import PresetsPanel
from .panels.style_panel import StylePanel
from .theme import apply_theme, current_palette
from .widgets.panel_scroll_area import PanelScrollArea

START_PRESET_ID: Final = "geometric/soft-gradient"
PANEL_WIDTH: Final = 340
ZOOM_STEP: Final = 1.25
ZOOM_MIN: Final = 0.25
ZOOM_MAX: Final = 4.0
ICON_SIZE: Final = 20

VIEW_ACTIONS: Final = {
    "view/checkerboard": ("checker", "Transparency checkerboard"),
    "view/grid": ("grid", "Pixel grid"),
    "view/safe_area": ("safe", "Padding guide"),
}


class MainWindow(QMainWindow):
    def __init__(self, services: Services | None = None) -> None:
        super().__init__()
        self.services = services or create_services()
        self.settings = self.services.settings
        self.projects = self.services.projects
        self.presets = default_library()
        self.undo = UndoStack(self.projects.document)
        self.undo.subscribe(self._update_actions)

        self._doc_unsubscribe: Callable[[], None] | None = None
        self._panels: list[PanelBase] = []
        self._actions: dict[str, QAction] = {}
        self._icon_names: dict[str, str] = {}

        self.setWindowTitle(APP_NAME)
        self.resize(1120, 720)
        self.setMinimumSize(900, 560)

        self._ctx = PanelContext(
            document=self.projects.document,
            undo=self.undo,
            presets=self.presets,
            preset_store=self.services.presets,
            settings=self.settings,
        )

        apply_theme(QApplication.instance(), str(self.settings.get("general/theme")))

        self._build_central()
        self._build_panels()
        self._build_actions()
        self._build_menus()
        self._build_toolbar()
        self._build_status_bar()

        self.projects.pathChanged.connect(lambda _path: self._update_title())
        self.settings.changed.connect(self._on_setting)

        self._attach(self.projects.document)
        if self.projects.document.layer_count == 0:
            self._apply_start_preset()
        self._sync_view_actions()
        self._offer_recovery()

    # -------------------------------------------------------------- building --
    def _build_central(self) -> None:
        self.preview = PreviewWidget(self.projects.document, self.settings)
        self.setCentralWidget(self.preview)

    def _build_panels(self) -> None:
        self._tabs = QTabWidget()
        self._tabs.setDocumentMode(True)

        panel_classes: list[type[PanelBase]] = [
            PresetsPanel, BasePanel, StylePanel, OverlayPanel, LayersPanel, ExportPanel,
        ]
        for cls in panel_classes:
            panel = cls(self._ctx)
            scroll = PanelScrollArea()
            scroll.setWidget(panel)
            self._tabs.addTab(scroll, panel.title)
            self._panels.append(panel)
            if cls is ExportPanel:
                self._export_scroll = scroll

        dock = QDockWidget("Options", self)
        dock.setObjectName("OptionsDock")
        dock.setFeatures(QDockWidget.DockWidgetFeature.DockWidgetMovable
                         | QDockWidget.DockWidgetFeature.DockWidgetFloatable)
        dock.setWidget(self._tabs)
        dock.setMinimumWidth(PANEL_WIDTH)
        self.addDockWidget(Qt.LeftDockWidgetArea, dock)
        self._dock = dock

    def _action(
        self,
        key: str,
        text: str,
        slot: Callable[[], None],
        shortcut: QKeySequence.StandardKey | str | None = None,
        icon: str | None = None,
        checkable: bool = False,
    ) -> QAction:
        action = QAction(text, self)
        if shortcut is not None:
            action.setShortcut(QKeySequence(shortcut))
        if icon is not None:
            self._icon_names[key] = icon
            action.setIcon(make_icon(icon, current_palette().text, ICON_SIZE))
        action.setCheckable(checkable)
        action.triggered.connect(lambda *_: slot())
        self._actions[key] = action
        return action

    def _build_actions(self) -> None:
        K = QKeySequence.StandardKey
        self._action("new", "New", self._new, K.New, icon="plus")
        self._action("open", "Open…", self._open, K.Open, icon="folder")
        self._action("save", "Save", self._save, K.Save, icon="save")
        self._action("save_as", "Save As…", self._save_as, K.SaveAs)
        self._action("export", "Export…", self._show_export, "Ctrl+E")
        self._action("batch", "Batch export…", self._batch_export)
        self._action("quit", "Quit", self.close, K.Quit)

        self._action("undo", "Undo", self._undo, K.Undo, icon="undo")
        self._action("redo", "Redo", self._redo, K.Redo, icon="redo")
        self._action("duplicate", "Duplicate layer", self._duplicate_layer, "Ctrl+J")
        self._action("preferences", "Preferences…", self._preferences, K.Preferences)

        for key, (action_key, text) in VIEW_ACTIONS.items():
            action = self._action(action_key, text, lambda: None, checkable=True)
            action.toggled.connect(partial(self._set_view, key))

        self._action("zoom_in", "Zoom in", partial(self._zoom, ZOOM_STEP), K.ZoomIn)
        self._action("zoom_out", "Zoom out", partial(self._zoom, 1 / ZOOM_STEP), K.ZoomOut)
        self._action("zoom_fit", "Actual size", self._zoom_fit, "Ctrl+0")

        self._action("about", "About Icon Studio", self._about)

    def _build_menus(self) -> None:
        menubar = self.menuBar()

        file_menu = menubar.addMenu("&File")
        for key in ("new", "open"):
            file_menu.addAction(self._actions[key])
        self._recent_menu = QMenu("Open &recent", self)
        self._recent_menu.aboutToShow.connect(self._fill_recent_menu)
        file_menu.addMenu(self._recent_menu)
        file_menu.addSeparator()
        for key in ("save", "save_as"):
            file_menu.addAction(self._actions[key])
        file_menu.addSeparator()
        for key in ("export", "batch"):
            file_menu.addAction(self._actions[key])
        file_menu.addSeparator()
        file_menu.addAction(self._actions["quit"])

        edit_menu = menubar.addMenu("&Edit")
        for key in ("undo", "redo"):
            edit_menu.addAction(self._actions[key])
        edit_menu.addSeparator()
        edit_menu.addAction(self._actions["duplicate"])
        edit_menu.addSeparator()
        edit_menu.addAction(self._actions["preferences"])

        view_menu = menubar.addMenu("&View")
        for _key, (action_key, _text) in VIEW_ACTIONS.items():
            view_menu.addAction(self._actions[action_key])
        view_menu.addSeparator()
        for key in ("zoom_in", "zoom_out", "zoom_fit"):
            view_menu.addAction(self._actions[key])

        help_menu = menubar.addMenu("&Help")
        help_menu.addAction(self._actions["about"])

    def _build_toolbar(self) -> None:
        bar = QToolBar("Main")
        bar.setMovable(False)
        bar.setIconSize(QSize(ICON_SIZE, ICON_SIZE))
        self.addToolBar(bar)
        self._toolbar = bar

        layout: list[str | None] = [
            "new", "open", "save", None,
            "undo", "redo", None,
            "checker", "grid", "safe",
        ]
        for key in layout:
            if key is None:
                bar.addSeparator()
            else:
                bar.addAction(self._actions[key])

    def _build_status_bar(self) -> None:
        self._info = QLabel()
        self.statusBar().addPermanentWidget(self._info)

    # ---------------------------------------------------------------- binding --
    def _attach(self, doc: IconDocument) -> None:
        """Point every consumer at doc. Called on startup, New, Open and Recover."""
        if self._doc_unsubscribe is not None:
            self._doc_unsubscribe()
        self._doc_unsubscribe = doc.subscribe(self._on_document)
        self._ctx.document = doc
        self.undo.reset(doc)
        for panel in self._panels:
            panel.bind(doc)
        self.preview.set_document(doc)
        self._on_document(Change.RESTORE)

    def _on_document(self, _change: Change) -> None:
        self._update_title()
        self._update_status()
        self._update_actions()

    def _on_setting(self, key: str, value: object) -> None:
        if key == "general/theme":
            apply_theme(QApplication.instance(), str(value))
            self._refresh_icons()
        elif key.startswith("view/"):
            self._sync_view_actions()
            self._update_status()

    # ------------------------------------------------------------------ state --
    def _update_title(self) -> None:
        self.setWindowTitle(f"{self.projects.display_name} — {APP_NAME}")

    def _update_status(self) -> None:
        doc = self.projects.document
        layer = doc.selected_layer
        selected = layer.name if layer is not None else "none"
        zoom = round(self.preview.zoom * 100)
        self._info.setText(
            f"{doc.layer_count} layer(s) · {doc.canvas_size} px · "
            f"selected: {selected} · zoom {zoom}%"
        )

    def _update_actions(self) -> None:
        undo = self._actions["undo"]
        undo.setEnabled(self.undo.can_undo)
        undo.setText(f"Undo {self.undo.undo_label}" if self.undo.can_undo else "Undo")
        redo = self._actions["redo"]
        redo.setEnabled(self.undo.can_redo)
        redo.setText(f"Redo {self.undo.redo_label}" if self.undo.can_redo else "Redo")
        self._actions["duplicate"].setEnabled(self.projects.document.selected is not None)

    def _sync_view_actions(self) -> None:
        for key, (action_key, _text) in VIEW_ACTIONS.items():
            action = self._actions[action_key]
            action.blockSignals(True)
            action.setChecked(bool(self.settings.get(key)))
            action.blockSignals(False)

    def _refresh_icons(self) -> None:
        for key, name in self._icon_names.items():
            self._actions[key].setIcon(make_icon(name, current_palette().text, ICON_SIZE))

    def _set_view(self, key: str, checked: bool) -> None:
        self.settings.set(key, bool(checked))

    # ---------------------------------------------------------------- startup --
    def _apply_start_preset(self) -> None:
        """Begin a new session with a starter icon, without leaving it as unsaved work."""
        preset = self.presets.get(START_PRESET_ID)
        if preset is None:
            return
        self.presets.apply(self.projects.document, preset)
        self.projects.document.mark_clean()
        self.undo.clear()

    def _offer_recovery(self) -> None:
        if not self.settings.get("general/restore_on_start"):
            return
        found = self.projects.recoveries()
        if not found:
            return
        newest = found[0]
        answer = QMessageBox.question(
            self,
            "Recover unsaved work",
            f"Icon Studio found unsaved work:\n\n{newest.label}\n\nRestore it?",
        )
        if answer != QMessageBox.StandardButton.Yes:
            return
        try:
            result = self.projects.recover(newest)
        except ProjectError as exc:
            QMessageBox.warning(self, "Could not recover", str(exc))
            return
        self._attach(result.document)
        self.statusBar().showMessage(f"Recovered {newest.name}", 6000)

    # ------------------------------------------------------------ discard/save --
    def _confirm_discard(self) -> bool:
        """Ask before losing unsaved work. True means it's safe to continue."""
        if not self.projects.is_dirty:
            return True

        box = QMessageBox(self)
        box.setIcon(QMessageBox.Icon.Question)
        box.setWindowTitle("Unsaved changes")
        box.setText(f"Save changes to {self.projects.display_name.rstrip('*')}?")
        box.setInformativeText("Your changes will be lost if you don't save them.")
        box.setStandardButtons(
            QMessageBox.StandardButton.Save
            | QMessageBox.StandardButton.Discard
            | QMessageBox.StandardButton.Cancel
        )
        box.setDefaultButton(QMessageBox.StandardButton.Save)
        clicked = box.standardButton(box.exec() and box.clickedButton())

        if clicked == QMessageBox.StandardButton.Save:
            return self._save()
        if clicked == QMessageBox.StandardButton.Discard:
            self.projects.discard_autosave()
            return True
        return False

    def _save(self) -> bool:
        if self.projects.path is None:
            return self._save_as()
        try:
            path = self.projects.save()
        except ProjectError as exc:
            QMessageBox.warning(self, "Could not save", str(exc))
            return False
        self.services.recent.add(RecentKind.PROJECT, path)
        self._update_title()
        self.statusBar().showMessage(f"Saved {path.name}", 4000)
        return True

    def _save_as(self) -> bool:
        path, _ = QFileDialog.getSaveFileName(
            self, "Save project", str(self.projects.default_save_path()),
            f"Icon Studio project (*{PROJECT_EXTENSION})",
        )
        if not path:
            return False
        try:
            saved = self.projects.save_as(path)
        except ProjectError as exc:
            QMessageBox.warning(self, "Could not save", str(exc))
            return False
        self.services.recent.add(RecentKind.PROJECT, saved)
        self._update_title()
        self.statusBar().showMessage(f"Saved {saved.name}", 4000)
        return True

    # ------------------------------------------------------------- file actions --
    def _new(self) -> None:
        if not self._confirm_discard():
            return
        self.projects.new()
        self._attach(self.projects.document)

    def _open(self) -> None:
        path, _ = QFileDialog.getOpenFileName(
            self, "Open project", str(PROJECTS_DIR),
            f"Icon Studio projects (*{PROJECT_EXTENSION})",
        )
        if path:
            self._open_path(path)

    def _open_path(self, path: str) -> None:
        if not self._confirm_discard():
            return
        try:
            result = self.projects.open(path)
        except ProjectError as exc:
            QMessageBox.warning(self, "Could not open project", str(exc))
            self.services.recent.remove(RecentKind.PROJECT, path)
            return
        self._attach(result.document)
        self.services.recent.add(RecentKind.PROJECT, result.path)
        if result.warnings:
            details = "\n".join(str(issue) for issue in result.warnings)
            QMessageBox.information(self, "Opened with warnings", details)
        self.statusBar().showMessage(f"Opened {result.path.name}", 4000)

    def _fill_recent_menu(self) -> None:
        self._recent_menu.clear()
        items = self.services.recent.items(RecentKind.PROJECT, existing_only=True)
        if not items:
            empty = self._recent_menu.addAction("No recent projects")
            empty.setEnabled(False)
            return
        for entry in items:
            action = self._recent_menu.addAction(Path(entry.path).name)
            action.setToolTip(entry.path)
            action.triggered.connect(lambda _checked=False, p=entry.path: self._open_path(p))
        self._recent_menu.addSeparator()
        clear = self._recent_menu.addAction("Clear menu")
        clear.triggered.connect(lambda *_: self.services.recent.clear(RecentKind.PROJECT))

    # ------------------------------------------------------------- edit actions --
    def _undo(self) -> None:
        self.undo.undo()

    def _redo(self) -> None:
        self.undo.redo()

    def _duplicate_layer(self) -> None:
        doc = self.projects.document
        index = doc.selected
        if index is None:
            return
        with self.undo.transaction("Duplicate layer"):
            doc.duplicate_layer(index)

    # ------------------------------------------------------------- view actions --
    def _zoom(self, factor: float) -> None:
        current = float(self.settings.get("view/zoom"))
        self.settings.set("view/zoom", max(ZOOM_MIN, min(ZOOM_MAX, current * factor)))

    def _zoom_fit(self) -> None:
        self.settings.set("view/zoom", 1.0)

    # ------------------------------------------------------------ dialogs/tools --
    def _show_export(self) -> None:
        self._dock.show()
        self._tabs.setCurrentWidget(self._export_scroll)

    def _batch_export(self) -> None:
        BatchExportDialog(self.settings, self).exec()

    def _preferences(self) -> None:
        PreferencesDialog(self.settings, self).exec()

    def _about(self) -> None:
        AboutDialog(self).exec()

    # ----------------------------------------------------------------- closing --
    def closeEvent(self, event: QCloseEvent) -> None:  # noqa: N802
        if not self._confirm_discard():
            event.ignore()
            return
        self.services.shutdown()
        event.accept()
