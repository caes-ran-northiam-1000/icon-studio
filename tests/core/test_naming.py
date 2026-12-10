from __future__ import annotations

from icon_studio.core.naming import check_folder, resolve_plan, unique_path
from icon_studio.model.export import ConflictPolicy, ExportTarget, ExportFormat


def _target(path, size=32):
    return ExportTarget(path=path, fmt=ExportFormat.PNG, size=size)


def test_unique_path_returns_original_when_free(tmp_path):
    target = tmp_path / "icon.png"
    assert unique_path(target) == target


def test_unique_path_counts_up(tmp_path):
    (tmp_path / "icon.png").write_bytes(b"")
    (tmp_path / "icon_2.png").write_bytes(b"")
    assert unique_path(tmp_path / "icon.png").name == "icon_3.png"


def test_unique_path_respects_claimed_names(tmp_path):
    claimed = {str(tmp_path / "icon.png").casefold()}
    assert unique_path(tmp_path / "icon.png", claimed).name == "icon_2.png"


def test_batch_duplicates_are_resolved_in_order(tmp_path):
    targets = [_target(tmp_path / "icon.png"), _target(tmp_path / "icon.png")]
    resolved = resolve_plan(targets, ConflictPolicy.RENAME)
    assert [r.path.name for r in resolved] == ["icon.png", "icon_2.png"]


def test_overwrite_policy_replaces_existing(tmp_path):
    (tmp_path / "icon.png").write_bytes(b"old")
    resolved = resolve_plan([_target(tmp_path / "icon.png")], ConflictPolicy.OVERWRITE)
    assert resolved[0].path.name == "icon.png"
    assert resolved[0].reason == "overwrite"


def test_skip_policy_marks_existing_as_skipped(tmp_path):
    (tmp_path / "icon.png").write_bytes(b"old")
    resolved = resolve_plan([_target(tmp_path / "icon.png")], ConflictPolicy.SKIP)
    assert resolved[0].path is None
    assert resolved[0].reason == "skipped"


def test_case_insensitive_collision_is_detected(tmp_path):
    targets = [_target(tmp_path / "Icon.png"), _target(tmp_path / "icon.png")]
    resolved = resolve_plan(targets, ConflictPolicy.RENAME)
    assert resolved[1].path.name == "icon_2.png"


def test_check_folder_creates_missing_folder(tmp_path):
    folder = tmp_path / "new" / "nested"
    assert check_folder(folder) is None
    assert folder.is_dir()


def test_check_folder_reports_file_in_the_way(tmp_path):
    blocker = tmp_path / "file"
    blocker.write_text("x", encoding="utf-8")
    assert check_folder(blocker) is not None
