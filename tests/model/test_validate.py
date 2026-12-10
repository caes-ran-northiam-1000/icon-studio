from __future__ import annotations

import pytest

from icon_studio.model.validate import (
    FORMAT_ID,
    FORMAT_VERSION,
    has_errors,
    validate_document,
)


def _project(**overrides):
    base = {
        "format": FORMAT_ID,
        "version": FORMAT_VERSION,
        "document": {"name": "Ok", "canvas_size": 512},
        "layers": [
            {
                "name": "Base",
                "base": {"shape": "rounded", "fill": {"color": "#5B8DEF"}},
                "overlay": {"kind": "none"},
            }
        ],
    }
    base.update(overrides)
    return base


def test_valid_project_has_no_issues():
    assert validate_document(_project()) == []


def test_non_object_is_error():
    issues = validate_document(["not", "an", "object"])
    assert has_errors(issues)


def test_wrong_format_name_is_error():
    issues = validate_document(_project(format="other"))
    assert any(i.path == "$.format" and i.level == "error" for i in issues)


def test_newer_version_is_refused():
    issues = validate_document(_project(version=FORMAT_VERSION + 1))
    assert any("newer version" in i.message for i in issues)


def test_bool_is_not_accepted_as_version():
    issues = validate_document(_project(version=True))
    assert has_errors(issues)


def test_unknown_top_level_key_is_warning_only():
    issues = validate_document(_project(extra="x"))
    assert not has_errors(issues)
    assert any(i.level == "warning" for i in issues)


def test_canvas_size_out_of_range():
    project = _project()
    project["document"]["canvas_size"] = 4
    assert has_errors(validate_document(project))


def test_bad_hex_color_is_error():
    project = _project()
    project["layers"][0]["base"]["fill"]["color"] = "blue"
    issues = validate_document(project)
    assert any("hex color" in i.message for i in issues)


def test_bad_shape_name_is_error():
    project = _project()
    project["layers"][0]["base"]["shape"] = "blob"
    assert has_errors(validate_document(project))


def test_padding_beyond_limit_is_error():
    project = _project()
    project["layers"][0]["base"]["padding"] = {"amount": 0.9}
    assert has_errors(validate_document(project))


def test_overlay_text_too_long_is_error():
    project = _project()
    project["layers"][0]["overlay"] = {"kind": "text", "text": "TOOLONG"}
    assert has_errors(validate_document(project))


def test_gradient_needs_two_stops():
    project = _project()
    project["layers"][0]["base"]["fill"]["gradient"] = {
        "angle": 0,
        "stops": [{"position": 0, "color": "#000000"}],
    }
    assert has_errors(validate_document(project))


def test_missing_image_file_is_warning(tmp_path):
    project = _project()
    project["layers"][0]["overlay"] = {
        "kind": "file",
        "file_path": "missing.svg",
    }
    issues = validate_document(project, base_dir=tmp_path)
    assert not has_errors(issues)
    assert any("not found" in i.message for i in issues)


def test_existing_image_file_has_no_warning(tmp_path):
    (tmp_path / "ok.svg").write_text("<svg/>", encoding="utf-8")
    project = _project()
    project["layers"][0]["overlay"] = {"kind": "file", "file_path": "ok.svg"}
    assert validate_document(project, base_dir=tmp_path) == []


def test_selected_index_must_match_a_layer():
    issues = validate_document(_project(selected=5))
    assert has_errors(issues)


def test_duplicate_layer_ids_are_warning_only():
    project = _project()
    project["layers"].append(dict(project["layers"][0]))
    project["layers"][0]["id"] = "same"
    project["layers"][1]["id"] = "same"
    issues = validate_document(project)
    assert not has_errors(issues)
    assert any("duplicate" in i.message for i in issues)


@pytest.mark.parametrize("value", [True, "1", 1.5])
def test_selected_must_be_whole_number(value):
    assert has_errors(validate_document(_project(selected=value)))


def test_user_asset_reference_is_found_in_application_asset_library(tmp_path, monkeypatch):
    from icon_studio.model import validate as validator

    asset_root = tmp_path / "application-data" / "assets"
    asset = asset_root / "user" / "logo.svg"
    asset.parent.mkdir(parents=True)
    asset.write_text("<svg/>", encoding="utf-8")
    monkeypatch.setattr(validator, "USER_ASSET_DIR", asset_root)

    project = _project()
    project["layers"][0]["overlay"] = {
        "kind": "file",
        "file_path": "user/logo.svg",
    }
    assert validate_document(project, base_dir=tmp_path / "project") == []


def test_bundled_symbol_virtual_path_is_validated(tmp_path, monkeypatch):
    from icon_studio.model import validate as validator

    symbol_root = tmp_path / "bundle" / "data" / "symbols"
    asset = symbol_root / "shapes" / "star.svg"
    asset.parent.mkdir(parents=True)
    asset.write_text("<svg/>", encoding="utf-8")
    monkeypatch.setattr(validator, "SYMBOL_DIR", symbol_root)

    project = _project()
    project["layers"][0]["overlay"] = {
        "kind": "file",
        "file_path": "@symbols/shapes/star.svg",
    }
    assert validate_document(project) == []


def test_bundled_virtual_path_rejects_parent_traversal(tmp_path, monkeypatch):
    from icon_studio.model import validate as validator

    monkeypatch.setattr(validator, "SYMBOL_DIR", tmp_path / "symbols")
    project = _project()
    project["layers"][0]["overlay"] = {
        "kind": "file",
        "file_path": "@symbols/../../secret.svg",
    }
    issues = validate_document(project)
    assert any("not found" in issue.message for issue in issues)
