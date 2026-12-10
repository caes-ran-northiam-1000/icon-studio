"""Layer: one stacked element of an icon.

A layer has three parts:
  base     the shape, its fill, border and padding
  overlay  what sits on top of the shape (text, glyph, symbol or file)
  effects  shadow and transform applied to the whole layer

A layer with Shape.NONE and no overlay content is empty. A layer with
Shape.NONE but an overlay is overlay-only, for example a badge floating over
a shape in a lower layer.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field

from .overlay import Overlay
from .style import Border, Copyable, Fill, Padding, Shadow, Shape, Transform, clamp, coerce_enum


def new_id() -> str:
    """Return a new unique layer identifier."""
    return uuid.uuid4().hex


@dataclass
class BaseShape(Copyable):
    shape: Shape = Shape.ROUNDED
    fill: Fill = field(default_factory=Fill)
    border: Border = field(default_factory=Border)
    padding: Padding = field(default_factory=Padding)

    def __post_init__(self) -> None:
        self.shape = coerce_enum(Shape, self.shape)


@dataclass
class Effects(Copyable):
    shadow: Shadow = field(default_factory=Shadow)
    transform: Transform = field(default_factory=Transform)


@dataclass
class Layer(Copyable):
    name: str = "Layer"
    base: BaseShape = field(default_factory=BaseShape)
    overlay: Overlay = field(default_factory=Overlay)
    effects: Effects = field(default_factory=Effects)
    visible: bool = True
    locked: bool = False
    opacity: float = 1.0
    id: str = field(default_factory=new_id)

    def __post_init__(self) -> None:
        self.name = (self.name or "").strip() or "Layer"
        self.visible = bool(self.visible)
        self.locked = bool(self.locked)
        self.opacity = clamp(self.opacity, 0.0, 1.0)

    @property
    def has_base(self) -> bool:
        return self.base.shape.has_geometry

    @property
    def has_overlay(self) -> bool:
        return self.overlay.has_content

    @property
    def is_empty(self) -> bool:
        return not (self.has_base or self.has_overlay)

    @property
    def is_overlay_only(self) -> bool:
        return not self.has_base and self.has_overlay
