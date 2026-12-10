from __future__ import annotations

import struct

import pytest
from PySide6.QtGui import QImage

from icon_studio.core.exporter import (
    ExportOptions,
    build_icns,
    build_ico,
    export_job,
    render_image,
)
from icon_studio.model.document import IconDocument
from icon_studio.model.export import ExportFormat, ExportJob
from icon_studio.model.layer import Layer
from icon_studio.model.style import Fill


@pytest.fixture
def doc(qapp):
    layer = Layer(name="Base")
    layer.base.fill = Fill.linear("#5B8DEF", "#4338CA")
    return IconDocument(name="export test", canvas_size=256, layers=[layer])


def test_render_image_has_requested_size(doc):
    image = render_image(doc, 64)
    assert image.size().width() == 64
    assert image.size().height() == 64


def test_png_export_writes_valid_png(doc, tmp_path):
    job = ExportJob(folder=tmp_path, base_name="icon", formats=[ExportFormat.PNG], sizes=[64])
    report = export_job(doc, job)
    assert report.ok
    assert len(report.written) == 1
    image = QImage(str(report.written[0]))
    assert not image.isNull()
    assert image.width() == 64


def test_svg_export_writes_svg_markup(doc, tmp_path):
    job = ExportJob(folder=tmp_path, base_name="icon", formats=[ExportFormat.SVG])
    report = export_job(doc, job)
    assert report.ok
    text = report.written[0].read_text(encoding="utf-8")
    assert "<svg" in text


def test_ico_header_matches_format(doc, tmp_path):
    job = ExportJob(folder=tmp_path, base_name="icon", formats=[ExportFormat.ICO], sizes=[32])
    report = export_job(doc, job)
    data = report.written[0].read_bytes()
    reserved, kind, count = struct.unpack("<HHH", data[:6])
    assert (reserved, kind, count) == (0, 1, 1)


def test_ico_256_stores_dimension_as_zero(qapp):
    png = b"\x89PNG"
    entry = build_ico(png, 256)[6:8]
    assert entry == b"\x00\x00"


def test_icns_chunk_type_matches_size():
    assert build_icns(b"\x89PNG", 512)[8:12] == b"ic09"


def test_icns_rejects_unsupported_size():
    with pytest.raises(ValueError):
        build_icns(b"x", 48)


def test_ico_rejects_size_over_256():
    with pytest.raises(ValueError):
        build_ico(b"x", 512)


def test_conflict_rename_keeps_existing_file(doc, tmp_path):
    job = ExportJob(folder=tmp_path, base_name="icon", formats=[ExportFormat.PNG], sizes=[32])
    export_job(doc, job)
    report = export_job(doc, job)
    names = sorted(p.name for p in report.written)
    assert names == ["icon_32_2.png"] or names == ["icon_32_2.png".replace("_2", "_2")]
    assert len(list(tmp_path.glob("icon_32*.png"))) == 2


def test_conflict_skip_leaves_existing_file(doc, tmp_path):
    from icon_studio.model.export import ConflictPolicy

    job = ExportJob(folder=tmp_path, base_name="icon", formats=[ExportFormat.PNG],
                    sizes=[32], on_conflict=ConflictPolicy.SKIP)
    export_job(doc, job)
    report = export_job(doc, job)
    assert report.written == []
    assert len(report.skipped) == 1


def test_bad_size_is_refused_before_writing(doc, tmp_path):
    job = ExportJob(folder=tmp_path, base_name="icon", formats=[ExportFormat.ICO], sizes=[512])
    with pytest.raises(ValueError):
        export_job(doc, job)
    assert list(tmp_path.iterdir()) == []


def test_cancel_stops_batch_early(doc, tmp_path):
    job = ExportJob(folder=tmp_path, base_name="icon", formats=[ExportFormat.PNG],
                    sizes=[16, 32, 64])
    calls = {"n": 0}

    def cancelled():
        calls["n"] += 1
        return calls["n"] > 1

    report = export_job(doc, job, cancelled=cancelled)
    assert report.cancelled
    assert len(report.written) == 1


def test_opaque_background_removes_transparency(doc, tmp_path):
    doc.background = Fill(color="#FFFFFF")
    job = ExportJob(folder=tmp_path, base_name="icon", formats=[ExportFormat.PNG], sizes=[32])
    options = ExportOptions(opaque_background="#000000")
    report = export_job(doc, job, options)
    image = QImage(str(report.written[0]))
    assert image.pixelColor(0, 0).alpha() == 255
