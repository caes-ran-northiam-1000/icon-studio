"""Panel tests: panels edit the document through undo, and refresh from it.

These use the offscreen platform, so no window appears.
"""

from __future__ import annotations

import pytest

from icon_studio.core.undo import UndoStack
from icon_studio.model.document import IconDocument
from icon_studio.model.layer import Layer
from icon_studio.model.overlay import OverlayKind
from icon_studio.model.style import Shape
from icon_studio.presets import PresetLibrary, default_library
from icon_studio.services.preset_store import PresetStore
from icon_studio.services.settings import Settings
from icon_studio.ui.panels import PanelContext
from icon_studio.ui.panels.base_panel import BasePanel
from icon_studio.ui.panels.layers_panel import LayersPanel
from icon_studio.ui.panels.overlay_panel import OverlayPanel
from icon_studio.ui.panels.style_panel import StylePanel
from icon_studio.ui.widgets.panel_scroll_area import PanelScrollArea


@pytest.fixture
def context(qapp, tmp_settings, tmp_path, tmp_user_dirs):
    doc = IconDocument(name="Panel test", layers=[Layer(name="Base")])
    library = default_library()
    return PanelContext(
        document=doc,
        undo=UndoStack(doc),
        presets=library,
        preset_store=PresetStore(folder=tmp_path / "presets", library=library),
        settings=Settings(tmp_settings),
    )


def test_base_panel_shape_change_is_undoable(context):
    panel = BasePanel(context)
    panel._shape.setCurrentIndex(panel._shape.findData(Shape.CIRCLE.value))
    assert context.document.get_layer(0).base.shape is Shape.CIRCLE
    context.undo.undo()
    assert context.document.get_layer(0).base.shape is Shape.ROUNDED


def test_panel_refreshes_after_external_edit(context):
    panel = BasePanel(context)
    context.document.get_layer(0)  # read only
    context.document.replace_layer(0, _with_shape(context.document.get_layer(0), Shape.STAR))
    assert panel._shape.currentData() == Shape.STAR.value


def test_locked_layer_refuses_edits(context):
    context.document.replace_layer(0, _locked(context.document.get_layer(0)))
    panel = BasePanel(context)
    assert panel.edit("Try", lambda layer: setattr(layer, "name", "x")) is False
    assert context.document.get_layer(0).name == "Base"


def test_layers_panel_add_and_delete(context):
    panel = LayersPanel(context)
    panel._add()
    assert context.document.layer_count == 2
    panel._delete()
    assert context.document.layer_count == 1


def test_layers_panel_visibility_works_on_locked_layer(context):
    context.document.replace_layer(0, _locked(context.document.get_layer(0)))
    panel = LayersPanel(context)
    panel._toggle_visible()
    assert context.document.get_layer(0).visible is False


def test_overlay_panel_kind_change_enables_matching_controls(context):
    panel = OverlayPanel(context)
    panel._kind.setCurrentIndex(panel._kind.findData(OverlayKind.GLYPH.value))
    assert context.document.get_layer(0).overlay.kind is OverlayKind.GLYPH
    assert panel._glyph.isEnabled()
    assert panel._glyph_picker.isEnabled()
    assert not panel._text.isEnabled()
    assert panel._appearance_group.isEnabled()


def test_overlay_panel_scroll_area_exposes_the_full_form(context, qapp):
    panel = OverlayPanel(context)
    scroll = PanelScrollArea()
    scroll.resize(320, 420)
    scroll.setWidget(panel)
    scroll.show()
    qapp.processEvents()

    assert scroll.verticalScrollBar().maximum() > 0


def test_overlay_panel_updates_controls_immediately_when_kind_changes(context):
    panel = OverlayPanel(context)

    # NONE -> TEXT must enable text controls without requiring a second refresh.
    panel._kind.setCurrentIndex(panel._kind.findData(OverlayKind.TEXT.value))
    assert context.document.selected_layer.overlay.kind is OverlayKind.TEXT
    assert panel._text.isEnabled()
    assert panel._appearance_group.isEnabled()

    # Switching modes must move the enabled state to the selected content type.
    panel._kind.setCurrentIndex(panel._kind.findData(OverlayKind.FILE.value))
    assert context.document.selected_layer.overlay.kind is OverlayKind.FILE
    assert panel._image.isEnabled()
    assert not panel._text.isEnabled()


def test_style_panel_padding_writes_fraction(context):
    panel = StylePanel(context)
    # emit=True simulates a user changing the slider. Programmatic set_value()
    # is intentionally silent so panel refreshes cannot create undo entries.
    panel._padding.set_value(20, emit=True)
    assert context.document.get_layer(0).base.padding.amount == pytest.approx(0.2)


def test_drag_of_slider_merges_into_one_undo_step(context):
    panel = StylePanel(context)
    for value in (10, 15, 20):
        panel._padding.set_value(value, emit=True)
    assert context.undo.history.count("Padding") == 1


def test_presets_panel_lists_every_category(context, qapp):
    from icon_studio.ui.panels.presets_panel import PresetsPanel

    panel = PresetsPanel(context)
    listed = [panel._category.itemText(i) for i in range(panel._category.count())]
    assert listed == context.presets.categories()


def test_applying_preset_is_one_undo_step(context, qapp):
    from icon_studio.ui.panels.presets_panel import PresetsPanel

    panel = PresetsPanel(context)
    preset = context.presets.presets()[0]
    panel._preset.setCurrentIndex(panel._preset.findData(preset.id))
    panel._apply()
    assert context.undo.history[-1].startswith("Apply preset")


def _with_shape(layer: Layer, shape: Shape) -> Layer:
    layer = layer.copy()
    layer.base.shape = shape
    return layer


def _locked(layer: Layer) -> Layer:
    layer = layer.copy()
    layer.locked = True
    return layer
