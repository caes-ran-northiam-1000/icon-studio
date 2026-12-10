"""Geometric presets: plain shapes with gradients, shadows and layering."""

from __future__ import annotations

from .loader import PresetPack, drop_shadow, gradient, layer, make_preset, solid

PACK_ID = "geometric"
TITLE = "Geometric"


def _p(name: str, **kwargs):  # type: ignore[no-untyped-def]
    return make_preset(name, pack=PACK_ID, category=TITLE, **kwargs)


PRESETS = (
    _p(
        "Soft Gradient",
        description="Rounded square with a blue to indigo gradient and a soft shadow.",
        tags=("gradient", "app", "default"),
        layers=[layer("Base", shape="rounded",
                      fill=gradient("#5B8DEF", "#4338CA"), shadow=drop_shadow())],
    ),
    _p(
        "Flat Circle",
        description="A single flat sky-blue circle with no effects.",
        tags=("flat", "circle", "minimal"),
        layers=[layer("Base", shape="circle", fill=solid("#0EA5E9"))],
    ),
    _p(
        "Squircle Mint",
        description="Squircle with a mint to deep teal gradient.",
        tags=("squircle", "gradient"),
        layers=[layer("Base", shape="squircle",
                      fill=gradient("#34D399", "#0F766E", angle=60),
                      shadow=drop_shadow(opacity=0.25))],
    ),
    _p(
        "Diamond Rose",
        description="Rose gradient diamond with extra padding.",
        tags=("diamond", "gradient", "pink"),
        layers=[layer("Base", shape="diamond",
                      fill=gradient("#F472B6", "#DB2777"), padding=0.14)],
    ),
    _p(
        "Hexagon Slate",
        description="Muted slate hexagon, good for tools and utilities.",
        tags=("hexagon", "flat", "utility"),
        layers=[layer("Base", shape="hexagon", fill=solid("#475569"), padding=0.1)],
    ),
    _p(
        "Stacked Duo",
        description="Two layers: a violet base with an amber circle on top.",
        tags=("layers", "multi"),
        layers=[
            layer("Back", shape="rounded",
                  fill=gradient("#6366F1", "#312E81"), shadow=drop_shadow()),
            layer("Front", shape="circle", fill=solid("#F59E0B"), padding=0.3,
                  shadow=drop_shadow(blur=0.03, opacity=0.25)),
        ],
    ),
)

PACK = PresetPack(id=PACK_ID, title=TITLE, presets=PRESETS)
