"""Batch export: run one export over many saved projects.

Each project file is loaded, planned with the same rules as the Export panel,
and written to the chosen folder. A failed file is logged and the batch goes
on. Output names come from each project's file name, so projects never write
over each other.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Final

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QApplication,
    QCheckBox,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QFileDialog,
    QFormLayout,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QListWidget,
    QPlainTextEdit,
    QProgressDialog,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from ...config import PNG_EXPORT_SIZES, PROJECT_EXTENSION, PROJECTS_DIR
from ...core.exporter import ExportOptions, export_job
from ...core.naming import check_folder
from ...library.assets import ASSET_ROOT
from ...model.export import ConflictPolicy, ExportFormat, ExportJob, size_is_valid
from ...model.serialize import DocumentLoadError, load_document
from ...services.settings import Settings

DEFAULT_SIZES: Final = (256, 512, 1024)
TEMPLATE: Final = "{name}_{size}"
CONFLICT_LABELS: Final = {
    ConflictPolicy.RENAME: "Keep both (rename)",
    ConflictPolicy.OVERWRITE: "Overwrite",
    ConflictPolicy.SKIP: "Skip existing",
}


@dataclass
class _Outcome:
    written: int = 0
    skipped: int = 0
    failed: list[str] = field(default_factory=list)


class BatchExportDialog(QDialog):
    def __init__(self, settings: Settings, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self._settings = settings
        self._files: list[Path] = []
        self.setWindowTitle("Batch export")
        self.setMinimumSize(640, 600)

        # Projects
        self._list = QListWidget()
        self._list.setSelectionMode(QListWidget.SelectionMode.ExtendedSelection)
        add = QPushButton("Add projects…")
        add.clicked.connect(self._add_files)
        remove = QPushButton("Remove selected")
        remove.clicked.connect(self._remove_selected)
        clear = QPushButton("Clear")
        clear.clicked.connect(self._clear)
        files_row = QHBoxLayout()
        files_row.addWidget(add)
        files_row.addWidget(remove)
        files_row.addWidget(clear)
        files_row.addStretch(1)

        # Formats
        self._formats: dict[ExportFormat, QCheckBox] = {}
        format_row = QHBoxLayout()
        preferred = settings.get("export/format")
        for fmt in ExportFormat:
            box = QCheckBox(fmt.name)
            box.setChecked(fmt.value == preferred)
            box.toggled.connect(self._update_summary)
            self._formats[fmt] = box
            format_row.addWidget(box)
        format_row.addStretch(1)

        # Sizes
        self._sizes: dict[int, QCheckBox] = {}
        size_grid = QGridLayout()
        for position, size in enumerate(PNG_EXPORT_SIZES):
            box = QCheckBox(f"{size} px")
            box.setChecked(size in DEFAULT_SIZES)
            box.toggled.connect(self._update_summary)
            self._sizes[size] = box
            size_grid.addWidget(box, position // 4, position % 4)

        # Output
        self._folder = QLineEdit(str(settings.get("export/folder")))
        self._folder.setReadOnly(True)
        choose = QPushButton("Choose…")
        choose.clicked.connect(self._choose_folder)
        folder_row = QHBoxLayout()
        folder_row.addWidget(self._folder, 1)
        folder_row.addWidget(choose)

        self._conflict = QComboBox()
        for policy, label in CONFLICT_LABELS.items():
            self._conflict.addItem(label, policy.value)
        index = self._conflict.findData(settings.get("export/conflict"))
        if index >= 0:
            self._conflict.setCurrentIndex(index)
        self._conflict.currentIndexChanged.connect(self._update_summary)

        form = QFormLayout()
        form.addRow("Formats", format_row)
        form.addRow("Sizes", size_grid)
        form.addRow("Folder", folder_row)
        form.addRow("Conflicts", self._conflict)

        self._summary = QLabel()
        self._summary.setWordWrap(True)
        self._status = QLabel()
        self._status.setWordWrap(True)
        self._log = QPlainTextEdit()
        self._log.setReadOnly(True)
        self._log.setPlaceholderText("Per-project results appear here.")

        self._run_button = QPushButton("Export all")
        self._run_button.setDefault(True)
        self._run_button.clicked.connect(self._run)
        buttons = QDialogButtonBox(QDialogButtonBox.StandardButton.Close)
        buttons.rejected.connect(self.reject)
        buttons.addButton(self._run_button, QDialogButtonBox.ButtonRole.ActionRole)

        layout = QVBoxLayout(self)
        layout.addWidget(QLabel("<b>Projects</b>"))
        layout.addWidget(self._list, 1)
        layout.addLayout(files_row)
        layout.addLayout(form)
        layout.addWidget(self._summary)
        layout.addWidget(self._log, 1)
        layout.addWidget(self._status)
        layout.addWidget(buttons)

        self._refresh_list()

    # --------------------------------------------------------------- inputs --
    def _chosen_formats(self) -> list[ExportFormat]:
        return [fmt for fmt, box in self._formats.items() if box.isChecked()]

    def _chosen_sizes(self) -> list[int]:
        return sorted(size for size, box in self._sizes.items() if box.isChecked())

    def _say(self, text: str) -> None:
        self._status.setText(text)

    def _set_busy(self, busy: bool) -> None:
        self._run_button.setEnabled(not busy)

    # -------------------------------------------------------------- projects --
    def _refresh_list(self) -> None:
        self._list.clear()
        for path in self._files:
            self._list.addItem(path.name)
            self._list.item(self._list.count() - 1).setToolTip(str(path))
        self._update_summary()

    def _add_files(self) -> None:
        paths, _ = QFileDialog.getOpenFileNames(
            self, "Choose projects", str(PROJECTS_DIR),
            f"Icon Studio projects (*{PROJECT_EXTENSION})",
        )
        for raw in paths:
            path = Path(raw)
            if path not in self._files:
                self._files.append(path)
        self._refresh_list()

    def _remove_selected(self) -> None:
        rows = sorted({index.row() for index in self._list.selectedIndexes()}, reverse=True)
        for row in rows:
            del self._files[row]
        self._refresh_list()

    def _clear(self) -> None:
        self._files.clear()
        self._refresh_list()

    def _choose_folder(self) -> None:
        chosen = QFileDialog.getExistingDirectory(self, "Choose export folder",
                                                  self._folder.text())
        if chosen:
            self._folder.setText(chosen)
            self._update_summary()

    # ---------------------------------------------------------------- planning --
    def _jobs_for(self, base_name: str, folder: str) -> list[ExportJob]:
        policy = self._conflict.currentData()
        sizes = self._chosen_sizes()
        jobs: list[ExportJob] = []
        for fmt in self._chosen_formats():
            if fmt.is_vector:
                job_sizes: list[int] = []
            else:
                job_sizes = [size for size in sizes if size_is_valid(fmt, size)]
                if not job_sizes:
                    continue
            jobs.append(ExportJob(
                folder=folder,
                base_name=base_name,
                formats=[fmt],
                sizes=job_sizes,
                name_template=TEMPLATE,
                on_conflict=policy,
            ))
        return jobs

    def _update_summary(self, *_args: object) -> None:
        folder = self._folder.text().strip() or "."
        jobs = self._jobs_for("preview", folder)
        if not self._files:
            self._summary.setText("Add one or more projects to begin.")
            return
        if not jobs:
            self._summary.setText("Choose at least one format and a size it supports.")
            return
        per_file = sum(len(job.plan()) for job in jobs)
        total = per_file * len(self._files)
        self._summary.setText(
            f"{len(self._files)} project(s) × {per_file} file(s) each = "
            f"{total} file(s) in {folder}."
        )

    # ------------------------------------------------------------------ running --
    def _run(self) -> None:
        if not self._files:
            self._say("Add at least one project.")
            return
        folder = self._folder.text().strip()
        if not folder:
            self._say("Choose an export folder.")
            return
        if not self._chosen_formats():
            self._say("Choose at least one format.")
            return
        if not self._chosen_sizes() and any(not f.is_vector for f in self._chosen_formats()):
            self._say("Choose at least one size.")
            return
        folder_error = check_folder(Path(folder))
        if folder_error:
            self._say(folder_error)
            return

        self._settings.set("export/folder", folder)
        self._settings.set("export/conflict", self._conflict.currentData())

        self._log.clear()
        self._set_busy(True)
        outcome = _Outcome()
        progress = QProgressDialog("Exporting…", "Cancel", 0, len(self._files), self)
        progress.setWindowModality(Qt.WindowModality.WindowModal)
        progress.setMinimumDuration(0)

        options = ExportOptions(asset_dir=ASSET_ROOT)
        try:
            for index, path in enumerate(self._files):
                if progress.wasCanceled():
                    self._log.appendPlainText("Cancelled.")
                    break
                progress.setLabelText(f"Exporting {path.name}")
                progress.setValue(index)
                QApplication.processEvents()
                self._export_one(path, folder, options, outcome,
                                 cancelled=progress.wasCanceled,
                                 tick=QApplication.processEvents)
            progress.setValue(len(self._files))
        finally:
            progress.close()
            self._set_busy(False)

        parts = [f"Wrote {outcome.written} file(s)."]
        if outcome.skipped:
            parts.append(f"Skipped {outcome.skipped} existing.")
        if outcome.failed:
            parts.append(f"{len(outcome.failed)} problem(s), see the log.")
        self._say(" ".join(parts))

    def _export_one(
        self,
        path: Path,
        folder: str,
        options: ExportOptions,
        outcome: _Outcome,
        *,
        cancelled: Callable[[], bool],
        tick: Callable[[], None],
    ) -> None:
        try:
            doc, warnings = load_document(path)
        except (DocumentLoadError, OSError) as exc:
            message = f"{path.name}: could not load ({exc})"
            outcome.failed.append(message)
            self._log.appendPlainText(message)
            return

        for warning in warnings:
            self._log.appendPlainText(f"{path.name}: {warning}")

        jobs = self._jobs_for(path.stem, folder)
        if not jobs:
            self._log.appendPlainText(f"{path.name}: no format and size combination to write.")
            return

        for job in jobs:
            try:
                report = export_job(doc, job, options,
                                    progress=lambda _i, _n: tick(),
                                    cancelled=cancelled)
            except (OSError, ValueError) as exc:
                message = f"{path.name}: {exc}"
                outcome.failed.append(message)
                self._log.appendPlainText(message)
                continue
            outcome.written += len(report.written)
            outcome.skipped += len(report.skipped)
            for where, error in report.failed:
                message = f"{where.name}: {error}"
                outcome.failed.append(message)
                self._log.appendPlainText(message)

        self._log.appendPlainText(f"{path.name}: done")
