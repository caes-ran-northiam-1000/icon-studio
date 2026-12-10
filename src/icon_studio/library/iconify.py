"""Iconify SVG import, sanitizing and attribution. Standard library only.

Iconify (https://iconify.design) hosts thousands of open icon sets, each with
its own license. Importing an icon does three things:

1. Downloads the SVG from api.iconify.design, or reads a local file.
2. Sanitizes it: scripts, foreign objects, event handlers and unsafe links are
   removed, and DOCTYPE or ENTITY declarations are rejected outright.
3. Stores it under the asset folder and records its license in attribution.json,
   so you can ship the credits with your app.

Monochrome icons use currentColor, which core/svg_tools.py replaces with the
overlay color. Full-color icons keep their own colors.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import re
import tempfile
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Final

from ..config import USER_DATA_DIR

API_BASE: Final = "https://api.iconify.design"
USER_AGENT: Final = "IconStudio/1.0 (icon design app)"
FETCH_TIMEOUT: Final = 10.0
MAX_SVG_BYTES: Final = 512 * 1024
MAX_INFO_BYTES: Final = 2 * 1024 * 1024
ICONIFY_DIR: Final = USER_DATA_DIR / "assets" / "iconify"
ATTRIBUTION_FILE: Final = "attribution.json"
ATTRIBUTION_FORMAT: Final = "icon-studio-attribution"
ATTRIBUTION_VERSION: Final = 1

SVG_NS: Final = "http://www.w3.org/2000/svg"
XLINK_NS: Final = "http://www.w3.org/1999/xlink"

_PREFIX_RE: Final = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
_NAME_RE: Final = re.compile(r"^[a-z0-9][a-z0-9-]{0,127}$")
_FORBIDDEN_DECL_RE: Final = re.compile(r"<!\s*(DOCTYPE|ENTITY)", re.IGNORECASE)
_DANGEROUS_TAGS: Final = frozenset({"script", "foreignObject", "iframe", "object", "embed"})
_UNSAFE_HREF_RE: Final = re.compile(r"^\s*(javascript:|https?:|data:text)", re.IGNORECASE)

_log = logging.getLogger("icon_studio.library.iconify")


class IconifyError(Exception):
    """Something about an icon or its download can't be used. The message is for the user."""


# ---------------------------------------------------------------- references --
@dataclass(frozen=True)
class IconRef:
    prefix: str   # collection, for example "mdi"
    name: str     # icon, for example "star"

    @classmethod
    def parse(cls, text: str) -> IconRef:
        prefix, sep, name = text.strip().partition(":")
        if not sep:
            raise IconifyError("Use the form prefix:name, for example mdi:star")
        prefix, name = prefix.strip().lower(), name.strip().lower()
        if not _PREFIX_RE.match(prefix):
            raise IconifyError(f"Invalid collection name: {prefix!r}")
        if not _NAME_RE.match(name):
            raise IconifyError(f"Invalid icon name: {name!r}")
        return cls(prefix, name)

    @property
    def tag(self) -> str:
        return f"{self.prefix}:{self.name}"

    @property
    def svg_url(self) -> str:
        return f"{API_BASE}/{self.prefix}/{self.name}.svg"

    @property
    def info_url(self) -> str:
        return f"{API_BASE}/{self.prefix}.json"


@dataclass(frozen=True)
class Attribution:
    """One imported icon and the license terms that apply to it."""

    icon: str
    prefix: str
    collection: str
    license_title: str
    license_spdx: str
    license_url: str
    author: str
    source_url: str
    imported_at: str
    path: str   # relative to the import folder

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# ------------------------------------------------------------------ sanitizing --
def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _clean_attributes(element: ET.Element) -> None:
    for key in list(element.attrib):
        name = _local(key)
        value = element.attrib[key]
        if name.lower().startswith("on") or (name == "href" and _UNSAFE_HREF_RE.match(value)):
            del element.attrib[key]


def _strip(parent: ET.Element) -> None:
    for child in list(parent):
        if _local(child.tag) in _DANGEROUS_TAGS:
            parent.remove(child)
            continue
        _clean_attributes(child)
        _strip(child)


def sanitize_svg(text: str) -> str:
    """Return a safe SVG string, or raise IconifyError if it can't be made safe."""
    if _FORBIDDEN_DECL_RE.search(text):
        raise IconifyError("The SVG contains a DOCTYPE or ENTITY declaration, which is not allowed")

    ET.register_namespace("", SVG_NS)
    ET.register_namespace("xlink", XLINK_NS)
    try:
        root = ET.fromstring(text)
    except ET.ParseError as exc:
        raise IconifyError(f"Not valid SVG: {exc}") from exc

    if _local(root.tag) != "svg":
        raise IconifyError("The file's root element is not <svg>")

    _clean_attributes(root)
    _strip(root)
    return ET.tostring(root, encoding="unicode")


# ------------------------------------------------------------------------ network --
def _http_get(url: str, limit: int) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=FETCH_TIMEOUT) as response:
            data = response.read(limit + 1)
    except urllib.error.HTTPError as exc:
        raise IconifyError(f"Iconify returned HTTP {exc.code} for {url}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise IconifyError(f"Could not reach Iconify: {exc}") from exc
    if len(data) > limit:
        raise IconifyError("The download is larger than expected, so it was refused")
    return data


def fetch_svg(ref: IconRef) -> str:
    """Download and sanitize one icon."""
    raw = _http_get(ref.svg_url, MAX_SVG_BYTES)
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise IconifyError("The icon is not UTF-8 text") from exc
    return sanitize_svg(text)


def _empty_meta(prefix: str) -> dict[str, str]:
    return {
        "collection": prefix,
        "license_title": "Unknown",
        "license_spdx": "",
        "license_url": "",
        "author": "",
    }


def fetch_collection_info(prefix: str) -> dict[str, str]:
    """License and author details for a collection. Missing fields keep their defaults."""
    raw = _http_get(f"{API_BASE}/{prefix}.json", MAX_INFO_BYTES)
    try:
        data = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise IconifyError("Collection details could not be read") from exc
    if not isinstance(data, dict):
        raise IconifyError("Collection details have an unexpected shape")

    meta = _empty_meta(prefix)
    info = data.get("info") if isinstance(data.get("info"), dict) else {}
    license_info = info.get("license") if isinstance(info.get("license"), dict) else {}
    author = info.get("author") if isinstance(info.get("author"), dict) else {}

    meta["collection"] = str(info.get("name") or meta["collection"])
    meta["license_title"] = str(license_info.get("title") or meta["license_title"])
    meta["license_spdx"] = str(license_info.get("spdx") or "")
    meta["license_url"] = str(license_info.get("url") or "")
    meta["author"] = str(author.get("name") or "")
    return meta


# ------------------------------------------------------------------ storage --
def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=".part")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp_name)
        raise


def _load_index(root: Path) -> list[dict[str, Any]]:
    index = root / ATTRIBUTION_FILE
    if not index.is_file():
        return []
    try:
        data = json.loads(index.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        _log.warning("Attribution index unreadable, starting fresh: %s", exc)
        return []
    icons = data.get("icons") if isinstance(data, dict) else None
    return [entry for entry in icons if isinstance(entry, dict)] if isinstance(icons, list) else []


def _update_index(root: Path, record: Attribution) -> None:
    entries = [e for e in _load_index(root) if e.get("icon") != record.icon]
    entries.append(record.to_dict())
    entries.sort(key=lambda e: str(e.get("icon", "")))
    payload = {"format": ATTRIBUTION_FORMAT, "version": ATTRIBUTION_VERSION, "icons": entries}
    _atomic_write(root / ATTRIBUTION_FILE, json.dumps(payload, indent=2) + "\n")


def import_icon(
    ref: IconRef,
    root: Path = ICONIFY_DIR,
    *,
    fetch_info: bool = True,
) -> Attribution:
    """Download an icon, store it under root/<prefix>/<name>.svg, and record its license.

    If collection details can't be fetched, the icon still imports and its
    license is marked "Unknown". Check that before you ship it.
    """
    svg = fetch_svg(ref)

    meta = _empty_meta(ref.prefix)
    if fetch_info:
        try:
            meta = fetch_collection_info(ref.prefix)
        except IconifyError as exc:
            _log.warning("License details unavailable for %s: %s", ref.prefix, exc)

    target = Path(root) / ref.prefix / f"{ref.name}.svg"
    _atomic_write(target, svg)

    record = Attribution(
        icon=ref.tag,
        prefix=ref.prefix,
        collection=meta["collection"],
        license_title=meta["license_title"],
        license_spdx=meta["license_spdx"],
        license_url=meta["license_url"],
        author=meta["author"],
        source_url=ref.svg_url,
        imported_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        path=target.relative_to(Path(root)).as_posix(),
    )
    _update_index(Path(root), record)
    _log.info("Imported %s to %s", ref.tag, target)
    return record


def attribution_markdown(root: Path = ICONIFY_DIR) -> str:
    """A credits file listing every imported icon and its license. Ship it with your app."""
    entries = sorted(_load_index(Path(root)), key=lambda e: str(e.get("icon", "")))
    lines = ["# Icon credits", ""]
    if not entries:
        lines.append("No Iconify icons have been imported.")
    for entry in entries:
        lines.append(f"- **{entry.get('icon', '?')}**: {entry.get('collection', '')}, "
                     f"{entry.get('license_title', 'Unknown')}"
                     + (f" ({entry.get('license_spdx')})" if entry.get("license_spdx") else "")
                     + (f", by {entry.get('author')}" if entry.get("author") else ""))
    return "\n".join(lines) + "\n"
