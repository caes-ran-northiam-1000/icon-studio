"""Badge presets: seals, stars, outlined discs and labelled ribbons."""

from __future__ import annotations

from .loader import PresetPack, drop_shadow, gradient, layer, make_preset, solid, symbol, text

PACK_ID = "badges"
TITLE = "Badges"


def _p(name: str, **kwargs):  # type: ignore[no-untyped-def]
    return make_preset(name, pack=PACK_ID, category=TITLE, **kwargs)


PRESETS = (
    _p(
        "Verified Seal",
        description="Scalloped seal with a green gradient and a white check mark.",
        tags=("seal", "verified", "gradient"),
        layers=[
            layer("Seal", shape="badge", fill=gradient("#34D399", "#059669"),
                  padding=0.06, shadow=drop_shadow(opacity=0.2)),
            layer("Check", shape="none",
                  overlay=symbol("check", "#FFFFFF", scale=0.4)),
        ],
    ),
    _p(
        "Gold Star",
        description="Gold star with a warm gradient.",
        tags=("star", "gold", "rating"),
        layers=[layer("Star", shape="star",
                      fill=gradient("#FDE68A", "#F59E0B"), padding=0.04)],
    ),
    _p(
        "Outlined Disc",
        description="White disc with a slate outline and an OK label.",
        tags=("circle", "outline", "label"),
        layers=[layer("Disc", shape="circle", fill=solid("#FFFFFF"),
                      border_width=0.05, border_color="#334155", padding=0.1,
                      overlay=text("OK", "#334155", scale=0.42))],
    ),
    _p(
        "New Ribbon",
        description="Red rounded tag with a bold NEW label.",
        tags=("ribbon", "label", "red"),
        layers=[layer("Tag", shape="rounded", fill=solid("#DC2626"), padding=0.12,
                      overlay=text("NEW", "#FFFFFF", scale=0.42))],
    ),
)

PACK = PresetPack(id=PACK_ID, title=TITLE, presets=PRESETS)
