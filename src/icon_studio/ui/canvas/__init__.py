"""Preview surface: the live icon view, its guides and the transparency background."""

from .checkerboard import draw_checkerboard
from .grid_overlay import draw_pixel_grid, draw_safe_area, draw_selection_box
from .preview import PreviewWidget

__all__ = [
    "PreviewWidget",
    "draw_checkerboard",
    "draw_pixel_grid",
    "draw_safe_area",
    "draw_selection_box",
]
