"""Tech and UI presets: icons for apps, toolbars and status indicators."""

from __future__ import annotations

from .loader import (
    PresetPack,
    drop_shadow,
    glyph,
    gradient,
    layer,
    make_preset,
    solid,
    symbol,
)

PACK_ID = "tech-ui"
TITLE = "Tech / UI"


def _p(name: str, **kwargs):  # type: ignore[no-untyped-def]
    return make_preset(name, pack=PACK_ID, category=TITLE, **kwargs)


PRESETS = (
    _p(
        "AI Sparkle",
        description="Blue gradient tile with a gold sparkle, for AI features.",
        tags=("ai", "sparkle", "gradient", "app"),
        layers=[layer("Tile", shape="rounded",
                      fill=gradient("#5B8DEF", "#4338CA"), shadow=drop_shadow(),
                      overlay=symbol("sparkle", "#FBBF24", scale=0.5))],
    ),
    _p(
        "Add Action",
        description="Green disc with a white plus, for create actions.",
        tags=("add", "action", "green"),
        layers=[layer("Disc", shape="circle", fill=solid("#22C55E"),
                      overlay=symbol("plus", "#FFFFFF", scale=0.5))],
    ),
    _p(
        "Done Check",
        description="Emerald disc with a white check, for completed states.",
        tags=("done", "check", "status"),
        layers=[layer("Disc", shape="circle",
                      fill=gradient("#10B981", "#047857"),
                      overlay=symbol("check", "#FFFFFF", scale=0.5))],
    ),
    _p(
        "Status Dot",
        description="Dark tile with a grey border and a red live dot.",
        tags=("status", "dot", "dark"),
        layers=[layer("Tile", shape="rounded", fill=solid("#1F2937"),
                      border_width=0.03, border_color="#9CA3AF",
                      overlay=symbol("dot", "#F87171", scale=0.4))],
    ),
    _p(
        "Note Glyph",
        description="White note tile with an indigo pencil glyph.",
        tags=("notes", "glyph", "light"),
        layers=[layer("Note", shape="rounded", fill=solid("#FFFFFF"),
                      border_width=0.03, border_color="#CBD5E1",
                      overlay=glyph("✎", "#4F46E5", scale=0.6))],
    ),
)

PACK = PresetPack(id=PACK_ID, title=TITLE, presets=PRESETS)
