from __future__ import annotations

import json

import pytest

from icon_studio.model.document import IconDocument
from icon_studio.model.layer import Layer
from icon_studio.model.overlay import Overlay, OverlayKind, Symbol
from icon_studio.model.serialize import (
    DocumentLoadError,
    document_from_dict,
    document_to_dict,
    load_document,
    save_document,
)
from icon_studio.model.style import Gradient, Shape


def _rich_document() -> IconDocument:
    layer = Layer(name="Rich")
    layer.base.shape = Shape.STAR
    layer.base.fill.gradient = Gradient.linear("#111111", "#EEEEEE", angle=30)
    layer.base.border.width = 0.04
    layer.overlay = Overlay(kind=OverlayKind.SYMBOL, symbol=Symbol.CHECK, scale=0.4)
    layer.effects.shadow.enabled = True
    layer.effects.transform.rotation = 15
    doc = IconDocument(name="Rich icon", canvas_size=512, layers=[layer])
    doc.author = "Tester"
    return doc


def test_round_trip_preserves_content():
    original = _rich_document()
    data = document_to_dict(original)
    restored = document_from_dict(data)

    assert restored.name == "Rich icon"
    assert restored.canvas_size == 512
    assert restored.author == "Tester"
    assert restored.get_layer(0).base.shape is Shape.STAR
    assert restored.get_layer(0).overlay.symbol is Symbol.CHECK
    assert restored.get_layer(0).effects.transform.rotation == 15


def test_round_trip_is_stable():
    data = document_to_dict(_rich_document())
    again = document_to_dict(document_from_dict(data))
    data["document"].pop("modified_at")
    again["document"].pop("modified_at")
    assert data == again


def test_missing_sections_fall_back_to_defaults():
    data = {
        "format": "icon-studio",
        "version": 1,
        "document": {"name": "Minimal"},
        "layers": [{"name": "Only name"}],
    }
    doc = document_from_dict(data)
    layer = doc.get_layer(0)
    assert layer.base.shape is Shape.ROUNDED
    assert layer.overlay.kind is OverlayKind.NONE


def test_invalid_document_raises_with_issues():
    with pytest.raises(DocumentLoadError) as info:
        document_from_dict({"format": "wrong", "version": 1})
    assert any(issue.path == "$.format" for issue in info.value.issues)


def test_save_and_load_file(tmp_path):
    path = save_document(_rich_document(), tmp_path / "icon")
    assert path.suffix == ".icstudio"
    doc, warnings = load_document(path)
    assert doc.name == "Rich icon"
    assert doc.is_dirty is False


def test_save_is_atomic_and_leaves_no_temp_files(tmp_path):
    save_document(_rich_document(), tmp_path / "icon.icstudio")
    leftovers = [p.name for p in tmp_path.iterdir() if p.name.startswith(".tmp-")]
    assert leftovers == []


def test_save_marks_document_clean(tmp_path):
    doc = _rich_document()
    # Construction creates a clean baseline; a real edit marks it dirty.
    doc.name = "Edited rich icon"
    assert doc.is_dirty
    save_document(doc, tmp_path / "icon.icstudio")
    assert not doc.is_dirty


def test_load_reports_invalid_json(tmp_path):
    bad = tmp_path / "broken.icstudio"
    bad.write_text("{not json", encoding="utf-8")
    with pytest.raises(DocumentLoadError):
        load_document(bad)


def test_saved_file_is_readable_json(tmp_path):
    path = save_document(_rich_document(), tmp_path / "icon.icstudio")
    raw = json.loads(path.read_text(encoding="utf-8"))
    assert raw["format"] == "icon-studio"
    assert raw["layers"][0]["base"]["shape"] == "star"
