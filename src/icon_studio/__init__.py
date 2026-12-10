"""Icon Studio: design and export custom app icons."""

from __future__ import annotations

from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as _package_version

__all__ = ["__version__"]

try:
    __version__: str = _package_version("icon-studio")
except PackageNotFoundError:  # running from source without installing
    __version__ = "1.0.0"
