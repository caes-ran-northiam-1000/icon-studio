"""Value types for colors, fills, borders, padding, shadows and transforms.

Everything here is plain data. Each class clamps or normalizes its values in
__post_init__, so an invalid object can't be built by accident. Loaded files
are checked earlier, in validate.py, so users get a readable report instead
of a crash.
"""

from __future__ import annotations

import copy
import re
from dataclasses import dataclass, field
from enum import Enum
from typing import TypeVar

from ..config import DEFAULT_ACCENT, DEFAULT_PADDING

E = TypeVar("E", bound=Enum)

PADDING_MAX: float = 0.45
BORDER_MAX: float = 0.25
SCALE_MIN: float = 0.1
SCALE_MAX: float = 2.0
OFFSET_LIMIT: float = 0.5

_HEX_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")


class ColorError(ValueError):
    """Raised when a value is not a usable hex color."""


def clamp(value: float, low: float, high: float) -> float:
    """Limit value to the range [low, high] and return it as a float."""
    return max(float(low), min(float(high), float(value)))


def normalize_color(value: str) -> str:
    """Return the color as #RRGGBB or #RRGGBBAA in upper case.

    Accepts #RGB, #RRGGBB and #RRGGBBAA. Raises ColorError otherwise.
    """
    if not isinstance(value, str) or not _HEX_RE.match(value):
        raise ColorError(f"Not a hex color: {value!r}")
    digits = value[1:]
    if len(digits) == 3:
        digits = "".join(ch * 2 for ch in digits)
    return "#" + digits.upper()


def is_valid_color(value: object) -> bool:
    """True if value is a hex color that normalize_color accepts."""
    try:
        normalize_color(value)  # type: ignore[arg-type]
    except ColorError:
        return False
    return True


def coerce_enum(enum_cls: type[E], value: object) -> E:
    """Turn a raw value such as "circle" into the matching enum member."""
    if isinstance(value, enum_cls):
        return value
    try:
        return enum_cls(value)
    except ValueError as exc:
        raise ValueError(f"{value!r} is not a valid {enum_cls.__name__}") from exc


class Copyable:
    """Mixin giving dataclasses an independent deep copy."""

    def copy(self):  # type: ignore[no-untyped-def]
        return copy.deepcopy(self)


class Shape(str, Enum):
    """Base shapes. NONE means the layer draws no base, only its overlay."""

    NONE = "none"
    ROUNDED = "rounded"
    SQUARE = "square"
    CIRCLE = "circle"
    SQUIRCLE = "squircle"
    DIAMOND = "diamond"
    HEXAGON = "hexagon"
    STAR = "star"
    BADGE = "badge"

    @property
    def has_geometry(self) -> bool:
        return self is not Shape.NONE


@dataclass
class GradientStop(Copyable):
    position: float  # 0.0 .. 1.0 along the gradient
    color: str

    def __post_init__(self) -> None:
        self.position = clamp(self.position, 0.0, 1.0)
        self.color = normalize_color(self.color)


@dataclass
class Gradient(Copyable):
    stops: list[GradientStop]
    angle: float = 45.0  # degrees; 0 runs left to right, 90 runs top to bottom

    def __post_init__(self) -> None:
        if len(self.stops) < 2:
            raise ValueError("A gradient needs at least two stops")
        self.stops = sorted(
            (GradientStop(s.position, s.color) for s in self.stops),
            key=lambda stop: stop.position,
        )
        self.angle = float(self.angle) % 360.0

    @classmethod
    def linear(cls, start: str, end: str, angle: float = 45.0) -> Gradient:
        return cls([GradientStop(0.0, start), GradientStop(1.0, end)], angle)


@dataclass
class Fill(Copyable):
    """A solid color, or a gradient when `gradient` is set.

    `color` is always kept. For a gradient it's the first stop's color, so a
    solid fallback exists if a renderer ignores gradients.
    """

    color: str = DEFAULT_ACCENT
    gradient: Gradient | None = None

    def __post_init__(self) -> None:
        self.color = normalize_color(self.color)

    @property
    def is_gradient(self) -> bool:
        return self.gradient is not None

    @classmethod
    def linear(cls, start: str, end: str, angle: float = 45.0) -> Fill:
        return cls(color=normalize_color(start), gradient=Gradient.linear(start, end, angle))


@dataclass
class Border(Copyable):
    width: float = 0.0  # fraction of icon size; 0 means no border
    color: str = "#FFFFFF"

    def __post_init__(self) -> None:
        self.width = clamp(self.width, 0.0, BORDER_MAX)
        self.color = normalize_color(self.color)

    @property
    def enabled(self) -> bool:
        return self.width > 0


@dataclass
class Padding(Copyable):
    amount: float = DEFAULT_PADDING  # fraction of icon size on each side

    def __post_init__(self) -> None:
        self.amount = clamp(self.amount, 0.0, PADDING_MAX)


@dataclass
class Shadow(Copyable):
    enabled: bool = False
    offset_x: float = 0.0   # fraction of icon size
    offset_y: float = 0.04
    blur: float = 0.06      # fraction of icon size
    color: str = "#000000"
    opacity: float = 0.35

    def __post_init__(self) -> None:
        self.enabled = bool(self.enabled)
        self.offset_x = clamp(self.offset_x, -OFFSET_LIMIT, OFFSET_LIMIT)
        self.offset_y = clamp(self.offset_y, -OFFSET_LIMIT, OFFSET_LIMIT)
        self.blur = clamp(self.blur, 0.0, 0.5)
        self.color = normalize_color(self.color)
        self.opacity = clamp(self.opacity, 0.0, 1.0)


@dataclass
class Transform(Copyable):
    rotation: float = 0.0   # degrees, normalized to -180 .. 180
    scale: float = 1.0
    offset_x: float = 0.0   # fraction of icon size
    offset_y: float = 0.0

    def __post_init__(self) -> None:
        self.rotation = ((float(self.rotation) + 180.0) % 360.0) - 180.0
        self.scale = clamp(self.scale, SCALE_MIN, SCALE_MAX)
        self.offset_x = clamp(self.offset_x, -OFFSET_LIMIT, OFFSET_LIMIT)
        self.offset_y = clamp(self.offset_y, -OFFSET_LIMIT, OFFSET_LIMIT)
