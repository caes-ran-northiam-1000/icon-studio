from __future__ import annotations

import json

import pytest

from icon_studio.presets import default_library
from icon_studio.presets.loader import (
    PresetError,
    PresetPack,
    load_pack_folder,
    make_preset,
    pack_from_dict,
    preset_from_dict,
    slugify,
    solid,
    layer,
)


def _good_entry(name="Test"):
    return {
        "name": name,
        "layers": [layer("Base", fill=solid("#5B8DEF"))],
    }


def test_slugify_is_ascii_and_hyphenated():
    assert slugify("Soft Gradient!") == "soft-gradient"
    assert slugify("   ") == "preset"


def test_make_preset_derives_id_from_pack_and_name():
    preset = make_preset("Soft Gradient", pack="geometric", category="Geometric",
                         layers=[layer("Base")])
    assert preset.id == "geometric/soft-gradient"


def test_preset_from_dict_accepts_valid_entry():
    preset = preset_from_dict(_good_entry(), pack_id="p", category="C")
    assert preset.name == "Test"
    assert preset.layer_count == 1


def test_preset_requires_a_name():
    with pytest.raises(PresetError):
        preset_from_dict({"layers": [layer("x")]}, pack_id="p", category="C")


def test_preset_requires_layers():
    with pytest.raises(PresetError):
        preset_from_dict({"name": "x", "layers": []}, pack_id="p", category="C")


def test_invalid_layer_is_rejected_with_reason():
    entry = _good_entry()
    entry["layers"][0]["base"]["shape"] = "blob"
    with pytest.raises(PresetError) as info:
        preset_from_dict(entry, pack_id="p", category="C")
    assert "shape" in str(info.value)


def test_pack_skips_bad_entries_and_keeps_good_ones():
    raw = {
        "format": "icon-studio-presets",
        "version": 1,
        "title": "Mixed",
        "presets": [_good_entry("Good"), {"name": "Bad", "layers": []}],
    }
    pack, issues = pack_from_dict(raw)
    assert [p.name for p in pack.presets] == ["Good"]
    assert len(issues) == 1


def test_duplicate_names_are_skipped_inside_a_pack():
    raw = {
        "format": "icon-studio-presets",
        "version": 1,
        "title": "Dupes",
        "presets": [_good_entry("Same"), _good_entry("Same")],
    }
    pack, issues = pack_from_dict(raw)
    assert len(pack.presets) == 1
    assert any("duplicate" in i.message for i in issues)


def test_wrong_pack_format_raises():
    with pytest.raises(PresetError):
        pack_from_dict({"format": "other", "version": 1, "title": "x", "presets": []})


def test_pack_round_trips_through_dict():
    preset = make_preset("Round", pack="p", category="Cat", layers=[layer("Base")])
    pack = PresetPack(id="p", title="Cat", presets=(preset,))
    again, issues = pack_from_dict(pack.to_dict())
    assert issues == []
    assert again.presets[0].name == "Round"


def test_load_pack_folder_reports_broken_files(tmp_path):
    good = {"format": "icon-studio-presets", "version": 1, "title": "Good",
            "presets": [_good_entry()]}
    (tmp_path / "good.json").write_text(json.dumps(good), encoding="utf-8")
    (tmp_path / "broken.json").write_text("{nope", encoding="utf-8")
    packs, issues = load_pack_folder(tmp_path)
    assert [p.title for p in packs] == ["Good"]
    assert any("broken.json" in i.path for i in issues)


def test_builtin_packs_all_load_cleanly():
    library = default_library()
    assert library.categories()
    for pack in library.packs():
        assert pack.presets, f"{pack.title} has no presets"


def test_every_builtin_preset_builds_a_document():
    for preset in default_library().presets():
        doc = preset.to_document()
        assert doc.layer_count == preset.layer_count
