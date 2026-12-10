from __future__ import annotations

import pytest

from icon_studio.model.document import MAX_LAYERS, Change, IconDocument
from icon_studio.model.layer import Layer


def test_default_document_is_empty_and_clean():
    doc = IconDocument()
    assert doc.layer_count == 0
    assert doc.selected is None
    assert not doc.is_dirty


def test_add_layer_selects_it_and_marks_dirty():
    doc = IconDocument()
    layer = doc.add_layer(Layer(name="One"))
    assert doc.layer_count == 1
    assert doc.selected == 0
    assert doc.selected_layer.id == layer.id
    assert doc.is_dirty


def test_add_layer_adopts_copy_not_reference():
    doc = IconDocument()
    source = Layer(name="Source")
    doc.add_layer(source)
    source.name = "Changed outside"
    assert doc.get_layer(0).name == "Source"


def test_duplicate_ids_are_reassigned():
    doc = IconDocument()
    first = Layer(name="A")
    doc.add_layer(first)
    doc.add_layer(first)
    ids = [layer.id for layer in doc.layers]
    assert len(set(ids)) == 2


def test_remove_layer_keeps_selection_on_neighbour():
    doc = IconDocument(layers=[Layer(name="a"), Layer(name="b"), Layer(name="c")])
    doc.select(1)
    doc.remove_layer(1)
    assert doc.layer_count == 2
    assert doc.selected == 1
    assert doc.selected_layer.name == "c"


def test_remove_last_layer_clears_selection():
    doc = IconDocument(layers=[Layer(name="only")])
    doc.remove_layer(0)
    assert doc.selected is None


def test_move_layer_selection_follows_moved_layer():
    doc = IconDocument(layers=[Layer(name="a"), Layer(name="b"), Layer(name="c")])
    doc.select(0)
    doc.move_layer(0, 2)
    assert [layer.name for layer in doc.layers] == ["b", "c", "a"]
    assert doc.selected == 2


def test_move_to_same_position_is_noop():
    doc = IconDocument(layers=[Layer(name="a"), Layer(name="b")])
    doc.mark_clean()
    doc.move_layer(0, 0)
    assert not doc.is_dirty


def test_duplicate_inserts_above_and_names_copy():
    doc = IconDocument(layers=[Layer(name="base")])
    copied = doc.duplicate_layer(0)
    assert doc.layer_count == 2
    assert copied.name == "base copy"
    assert doc.selected == 1


def test_replace_layer_keeps_original_id():
    doc = IconDocument(layers=[Layer(name="old")])
    original_id = doc.get_layer(0).id
    doc.replace_layer(0, Layer(name="new", id="other"))
    assert doc.get_layer(0).name == "new"
    assert doc.get_layer(0).id == original_id


def test_canvas_size_is_range_checked():
    doc = IconDocument()
    with pytest.raises(ValueError):
        doc.canvas_size = 4
    with pytest.raises(ValueError):
        IconDocument(canvas_size=99999)


def test_blank_name_falls_back_to_default():
    doc = IconDocument(name="   ")
    assert doc.name == "Untitled icon"


def test_selection_change_does_not_dirty():
    doc = IconDocument(layers=[Layer(name="a"), Layer(name="b")])
    doc.mark_clean()
    doc.select(1)
    assert not doc.is_dirty


def test_listener_receives_change_kind():
    doc = IconDocument()
    seen: list[Change] = []
    doc.subscribe(seen.append)
    doc.add_layer(Layer(name="x"))
    doc.canvas_size = 128
    assert seen == [Change.LAYERS, Change.CANVAS]


def test_unsubscribe_stops_notifications():
    doc = IconDocument()
    seen: list[Change] = []
    stop = doc.subscribe(seen.append)
    stop()
    doc.add_layer(Layer(name="x"))
    assert seen == []


def test_broken_listener_does_not_break_editing():
    doc = IconDocument()

    def broken(_change):
        raise RuntimeError("boom")

    doc.subscribe(broken)
    doc.add_layer(Layer(name="x"))
    assert doc.layer_count == 1


def test_layer_limit_is_enforced():
    doc = IconDocument()
    for i in range(MAX_LAYERS):
        doc.add_layer(Layer(name=f"L{i}"))
    with pytest.raises(ValueError):
        doc.add_layer(Layer(name="overflow"))


def test_snapshot_and_restore_round_trip():
    doc = IconDocument(name="before", layers=[Layer(name="a")])
    state = doc.snapshot()
    doc.name = "after"
    doc.add_layer(Layer(name="b"))
    doc.restore(state)
    assert doc.name == "before"
    assert doc.layer_count == 1


def test_copy_is_independent():
    doc = IconDocument(layers=[Layer(name="a")])
    clone = doc.copy()
    clone.add_layer(Layer(name="b"))
    assert doc.layer_count == 1
    assert clone.layer_count == 2
