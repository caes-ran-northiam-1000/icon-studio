from __future__ import annotations

import json

import pytest

from icon_studio.model.document import IconDocument
from icon_studio.model.layer import Layer
from icon_studio.services.project_io import ProjectError, ProjectService, list_recoveries


@pytest.fixture
def service(qapp, tmp_path):
    doc = IconDocument(name="Work", layers=[Layer(name="a")])
    return ProjectService(doc, autosave_dir=tmp_path / "autosave", interval_ms=60_000)


def test_save_then_open_restores_document(service, tmp_path):
    target = tmp_path / "work.icstudio"
    service.save(target)
    assert service.path == target
    assert not service.is_dirty

    other = ProjectService(autosave_dir=tmp_path / "autosave")
    result = other.open(target)
    assert result.document.name == "Work"
    assert result.document.layer_count == 1


def test_save_without_path_on_new_project_raises(service):
    with pytest.raises(ProjectError):
        service.save()


def test_open_invalid_file_raises_project_error(service, tmp_path):
    bad = tmp_path / "bad.icstudio"
    bad.write_text(json.dumps({"format": "nope"}), encoding="utf-8")
    with pytest.raises(ProjectError):
        service.open(bad)


def test_autosave_writes_recovery_copy_when_dirty(service):
    service.document.add_layer(Layer(name="b"))
    path = service.autosave_now()
    assert path is not None and path.exists()
    assert path.with_name(path.name + ".meta.json").exists()


def test_autosave_skips_clean_document(service):
    assert service.autosave_now() is None


def test_autosave_does_not_clear_dirty_flag(service):
    service.document.add_layer(Layer(name="b"))
    service.autosave_now()
    assert service.is_dirty


def test_save_discards_recovery_copy(service, tmp_path):
    service.document.add_layer(Layer(name="b"))
    autosave = service.autosave_now()
    service.save(tmp_path / "work.icstudio")
    assert not autosave.exists()


def test_recovery_is_listed_for_other_session(service, tmp_path):
    service.document.add_layer(Layer(name="b"))
    service.autosave_now()

    found = list_recoveries(tmp_path / "autosave", exclude_session="someone-else")
    assert len(found) == 1
    assert found[0].session_id == service.session_id


def test_own_session_is_excluded_from_recoveries(service, tmp_path):
    service.document.add_layer(Layer(name="b"))
    service.autosave_now()
    assert service.recoveries() == []


def test_recover_restores_work_and_session(service, tmp_path, qapp):
    service.document.add_layer(Layer(name="b"))
    service.autosave_now()
    session = service.session_id

    fresh = ProjectService(autosave_dir=tmp_path / "autosave")
    recovery = list_recoveries(tmp_path / "autosave", exclude_session=fresh.session_id)[0]
    result = fresh.recover(recovery)
    assert result.document.layer_count == 2
    assert fresh.session_id == session


def test_shutdown_keeps_recovery_only_when_dirty(service):
    service.document.add_layer(Layer(name="b"))
    service.autosave_now()
    service.shutdown()
    assert service.autosave_path.exists()


def test_shutdown_removes_recovery_when_clean(service, tmp_path):
    service.document.add_layer(Layer(name="b"))
    service.autosave_now()
    service.save(tmp_path / "done.icstudio")
    service.shutdown()
    assert not service.autosave_path.exists()


def test_replace_document_starts_new_session(service):
    before = service.session_id
    service.new()
    assert service.session_id != before
