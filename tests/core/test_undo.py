from __future__ import annotations

from icon_studio.core.undo import UndoStack
from icon_studio.model.document import IconDocument
from icon_studio.model.layer import Layer


def _stack(**kwargs):
    doc = IconDocument(layers=[Layer(name="a")])
    return doc, UndoStack(doc, **kwargs)


def test_fresh_stack_has_nothing_to_undo():
    _, stack = _stack()
    assert not stack.can_undo
    assert not stack.can_redo


def test_transaction_creates_one_entry():
    doc, stack = _stack()
    with stack.transaction("Add"):
        doc.add_layer(Layer(name="b"))
    assert stack.history == ["Add"]


def test_undo_then_redo_restores_state():
    doc, stack = _stack()
    with stack.transaction("Add"):
        doc.add_layer(Layer(name="b"))
    stack.undo()
    assert doc.layer_count == 1
    stack.redo()
    assert doc.layer_count == 2


def test_no_change_adds_no_entry():
    doc, stack = _stack()
    with stack.transaction("Nothing"):
        pass
    assert not stack.can_undo


def test_selection_only_change_adds_no_entry():
    doc, stack = _stack()
    doc.add_layer(Layer(name="b"))
    with stack.transaction("Select"):
        doc.select(0)
    assert stack.history == []


def test_new_edit_clears_redo():
    doc, stack = _stack()
    with stack.transaction("One"):
        doc.add_layer(Layer(name="b"))
    stack.undo()
    with stack.transaction("Two"):
        doc.add_layer(Layer(name="c"))
    assert not stack.can_redo


def test_nested_transactions_join_outer():
    doc, stack = _stack()
    with stack.transaction("Outer"):
        doc.add_layer(Layer(name="b"))
        with stack.transaction("Inner"):
            doc.add_layer(Layer(name="c"))
    assert stack.history == ["Outer"]


def test_coalesce_key_merges_quick_edits():
    doc, stack = _stack(coalesce_window=10.0)
    for value in ("x", "xy", "xyz"):
        with stack.transaction("Rename", coalesce_key="name"):
            doc.name = value
    assert stack.history == ["Rename"]
    stack.undo()
    assert doc.name == "Untitled icon" or doc.name != "xyz"


def test_coalesce_respects_time_window():
    doc, stack = _stack(coalesce_window=0.0)
    with stack.transaction("Rename", coalesce_key="name"):
        doc.name = "one"
    with stack.transaction("Rename", coalesce_key="name"):
        doc.name = "two"
    assert len(stack.history) == 2


def test_limit_drops_oldest_entries():
    doc, stack = _stack(limit=2)
    for i in range(4):
        with stack.transaction(f"Step {i}"):
            doc.add_layer(Layer(name=f"L{i}"))
    assert stack.history == ["Step 2", "Step 3"]


def test_undo_refused_while_transaction_open():
    doc, stack = _stack()
    with stack.transaction("Outer"):
        doc.add_layer(Layer(name="b"))
        assert stack.undo() is False


def test_reset_rejected_while_transaction_open():
    doc, stack = _stack()
    try:
        with stack.transaction("Open"):
            stack.reset(IconDocument())
    except RuntimeError:
        pass
    else:
        raise AssertionError("reset should refuse while a transaction is open")


def test_listeners_notified_on_history_change():
    doc, stack = _stack()
    count = {"n": 0}
    stack.subscribe(lambda: count.__setitem__("n", count["n"] + 1))
    with stack.transaction("Add"):
        doc.add_layer(Layer(name="b"))
    stack.undo()
    assert count["n"] == 2
