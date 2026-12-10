"""Monogram presets: one or two letters on a shape."""

from __future__ import annotations

from .loader import PresetPack, drop_shadow, gradient, layer, make_preset, solid, text

PACK_ID = "monogram"
TITLE = "Monogram"


def _p(name: str, **kwargs):  # type: ignore[no-untyped-def]
    return make_preset(name, pack=PACK_ID, category=TITLE, **kwargs)


PRESETS = (
    _p(
        "Round Initial",
        description="Violet gradient disc with a single white letter.",
        tags=("letter", "circle", "gradient"),
        layers=[layer("Disc", shape="circle",
                      fill=gradient("#A78BFA", "#6D28D9"),
                      shadow=drop_shadow(), overlay=text("A", scale=0.55))],
    ),
    _p(
        "Square Initial",
        description="Near-black rounded square with a white letter.",
        tags=("letter", "flat", "dark"),
        layers=[layer("Tile", shape="rounded", fill=solid("#111827"),
                      overlay=text("M", scale=0.55))],
    ),
    _p(
        "Hex Initial",
        description="Orange hexagon with a white letter.",
        tags=("letter", "hexagon", "gradient"),
        layers=[layer("Hex", shape="hexagon",
                      fill=gradient("#FB923C", "#EA580C"), padding=0.1,
                      overlay=text("K", scale=0.5))],
    ),
    _p(
        "Double Letter",
        description="Teal tile with two letters, for a company or product pair.",
        tags=("letters", "two", "teal"),
        layers=[layer("Tile", shape="rounded",
                      fill=gradient("#14B8A6", "#0F766E"),
                      overlay=text("AB", scale=0.45))],
    ),
)

PACK = PresetPack(id=PACK_ID, title=TITLE, presets=PRESETS)
