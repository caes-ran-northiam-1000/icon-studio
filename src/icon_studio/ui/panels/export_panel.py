"""Export panel: destination, formats, sizes, conflicts, and the Generate button.

One ExportJob is built per format, because each format accepts a different set
of sizes. Chosen sizes a format can't use are skipped with a note, instead of
failing the whole export.

export_job() runs on the GUI thread. The progress callback calls
processEvents() so the window stays responsive. Moving the export to a worker
thread is the next step if very large batches become slow.
"""

from __future__ import annotations

from pathlib import Path

from PySide6.QtWidgets import (
    QApplication,
    QCheckBox,
    QComboBox,
    QFileDialog,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QProgressBar,
    QPushButton,
)

from ...config import PNG_EXPORT_SIZES, default_export_dir
from ...core.exporter import ExportOptions, export_job
from ...core.naming import check_folder
from ...library.assets import ASSET_ROOT
from ...model.export import ConflictPolicy, ExportFormat, ExportJob, size_is_valid
from ..widgets import ColorButton
from . import PanelBase, form_group, select_data

DEFAULT_TEMPLATE = "{name}_{size}"
DEFAULT_SIZES: tuple[int, ...] = (256, 512, 1024)
SIZE_COLUMNS = 4

Result = tuple[list[Path], list[Path], list[tuple[str, str]]]


class ExportPanel(PanelBase):
    title = "Export"

    def _build(self) -> None:
        settings = self.ctx.settings

        # Destination
        self._folder = QLineEdit(str(settings.get("export/folder")))
        self._folder.setReadOnly(True)
        browse = QPushButton("Choose…")
        browse.clicked.connect(self._choose_folder)
        folder_row = QHBoxLayout()
        folder_row.addWidget(self._folder, 1)
        folder_row.addWidget(browse)

        self._name = QLineEdit()
        self._name.setPlaceholderText("Icon name")
        self._template = QLineEdit(DEFAULT_TEMPLATE)
        self._template.setToolTip("Placeholders: {name} and {size}")

        # Formats
        self._formats: dict[ExportFormat, QCheckBox] = {}
        format_row = QHBoxLayout()
        preferred = settings.get("export/format")
        for fmt in ExportFormat:
            box = QCheckBox(fmt.name)
            box.setChecked(fmt.value == preferred)
            self._formats[fmt] = box
            format_row.addWidget(box)
        format_row.addStretch(1)

        # Sizes
        self._sizes: dict[int, QCheckBox] = {}
        size_grid = QGridLayout()
        preferred_size = int(settings.get("export/size"))
        for position, size in enumerate(PNG_EXPORT_SIZES):
            box = QCheckBox(f"{size} px")
            box.setChecked(size in DEFAULT_SIZES or size == preferred_size)
            self._sizes[size] = box
            size_grid.addWidget(box, position // SIZE_COLUMNS, position % SIZE_COLUMNS)

        # Conflicts and background
        self._conflict = QComboBox()
        for policy, label in (
            (ConflictPolicy.RENAME, "Keep both (rename)"),
            (ConflictPolicy.OVERWRITE, "Overwrite"),
            (ConflictPolicy.SKIP, "Skip existing"),
        ):
            self._conflict.addItem(label, policy.value)
        select_data(self._conflict, settings.get("export/conflict"))

        self._opaque = QCheckBox("Solid background (no transparency)")
        self._opaque.setChecked(bool(settings.get("export/opaque_background")))
        self._opaque.toggled.connect(lambda on: self._opaque_colour.setEnabled(on))
        self._opaque_colour = ColorButton(str(settings.get("export/background_color")))
        self._opaque_colour.setEnabled(self._opaque.isChecked())

        self._root.addWidget(form_group("Destination", [
            ("Folder", folder_row),
            ("Name", self._name),
            ("File name", self._template),
        ]))
        self._root.addWidget(form_group("Formats & sizes", [
            ("Formats", format_row),
            ("Sizes", size_grid),
        ]))
        self._root.addWidget(form_group("Output", [
            ("Conflicts", self._conflict),
            ("", self._opaque),
            ("Colour", self._opaque_colour),
        ]))

        self._generate_button = QPushButton("Generate")
        self._generate_button.setDefault(True)
        self._generate_button.clicked.connect(self._generate)
        self._progress = QProgressBar()
        self._progress.setTextVisible(False)
        self._progress.setRange(0, 1)
        self._status = QLabel()
        self._status.setWordWrap(True)

        self._root.addWidget(self._generate_button)
        self._root.addWidget(self._progress)
        self._root.addWidget(self._status)
        self._running = False

    def refresh(self) -> None:
        self._name.setPlaceholderText(self.doc.name)

    # ------------------------------------------------------------ inputs --
    def _choose_folder(self) -> None:
        start = self._folder.text() or str(default_export_dir())
        chosen = QFileDialog.getExistingDirectory(self, "Choose export folder", start)
        if chosen:
            self._folder.setText(chosen)

    def _chosen_formats(self) -> list[ExportFormat]:
        return [fmt for fmt, box in self._formats.items() if box.isChecked()]

    def _chosen_sizes(self) -> list[int]:
        return sorted(size for size, box in self._sizes.items() if box.isChecked())

    def _say(self, text: str) -> None:
        self._status.setText(text)

    def _set_running(self, running: bool) -> None:
        self._running = running
        self._generate_button.setEnabled(not running)

    # ------------------------------------------------------------ jobs --
    def _build_jobs(self, base_name: str, template: str, policy: str,
                    formats: list[ExportFormat], sizes: list[int],
                    folder: str) -> tuple[list[ExportJob], list[str]]:
        jobs: list[ExportJob] = []
        notes: list[str] = []
        for fmt in formats:
            if fmt.is_vector:
                job_sizes: list[int] = []
            else:
                job_sizes = [size for size in sizes if size_is_valid(fmt, size)]
                if not job_sizes:
                    notes.append(f"{fmt.name} skipped: none of the chosen sizes suit it.")
                    continue
            jobs.append(ExportJob(
                folder=folder,
                base_name=base_name,
                formats=[fmt],
                sizes=job_sizes,
                name_template=template,
                on_conflict=policy,
            ))
        return jobs, notes

    def _generate(self) -> None:
        if self._running:
            return
        doc = self.doc
        if doc.layer_count == 0:
            self._say("Add a layer before exporting.")
            return

        folder = self._folder.text().strip()
        formats = self._chosen_formats()
        sizes = self._chosen_sizes()
        if not folder:
            self._say("Choose a folder first.")
            return
        if not formats:
            self._say("Choose at least one format.")
            return
        if not sizes and any(not fmt.is_vector for fmt in formats):
            self._say("Choose at least one size.")
            return

        policy = self._conflict.currentData()
        base_name = self._name.text().strip() or doc.name
        template = self._template.text().strip() or DEFAULT_TEMPLATE

        jobs, notes = self._build_jobs(base_name, template, policy, formats, sizes, folder)
        if not jobs:
            self._say(" ".join(notes))
            return

        problems = [problem for job in jobs for problem in job.problems()]
        if problems:
            self._say(" ".join(problems))
            return

        folder_error = check_folder(Path(folder))
        if folder_error:
            self._say(folder_error)
            return

        self.ctx.settings.set("export/folder", folder)
        self.ctx.settings.set("export/conflict", policy)

        options = ExportOptions(
            asset_dir=ASSET_ROOT,
            opaque_background=self._opaque_colour.color() if self._opaque.isChecked() else None,
        )
        total = sum(len(job.plan()) for job in jobs)
        self._progress.setRange(0, max(total, 1))
        self._progress.setValue(0)

        self._set_running(True)
        written: list[Path] = []
        skipped: list[Path] = []
        failed: list[tuple[str, str]] = []
        offset = 0
        try:
            for job in jobs:
                count = len(job.plan())

                def progress(index: int, _total: int, base: int = offset) -> None:
                    self._progress.setValue(base + index)
                    QApplication.processEvents()

                try:
                    report = export_job(doc, job, options, progress=progress)
                except (OSError, ValueError) as exc:
                    failed.append((job.formats[0].name, str(exc)))
                else:
                    written.extend(report.written)
                    skipped.extend(report.skipped)
                    failed.extend((str(path), error) for path, error in report.failed)
                offset += count
        finally:
            self._set_running(False)
            self._progress.setValue(total)

        lines = [f"Wrote {len(written)} file(s) to {folder}."]
        if skipped:
            lines.append(f"Skipped {len(skipped)} existing file(s).")
        if failed:
            details = "; ".join(f"{Path(where).name}: {error}" for where, error in failed)
            lines.append(f"Failed: {details}")
        lines.extend(notes)
        self._say(" ".join(lines))
