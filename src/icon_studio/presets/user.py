"""User-saved presets: turn a document into a preset, and read the user folder.

Writing files is the job of services/preset_store.py. This module converts
between documents and presets, and reads the user preset folder through the
shared loader, so user packs are checked exactly like built-in JSON packs.
"""

from __future__ import annotations

from collections.abc import Sequence

from ..config import USER_PRESET_DIR
from ..model.document import IconDocument
from ..model.serialize import document_to_dict
from ..model.validate import Issue
from .loader import Preset, PresetError, PresetPack, load_pack_folder, make_preset

USER_PACK_ID = "user"
USER_CATEGORY = "My Presets"


def preset_from_document(
    doc: IconDocument,
    name: str,
    *,
    description: str = "",
    tags: Sequence[str] = (),
) -> Preset:
    """Snapshot a document's layers, canvas and background as a user preset."""
    if doc.layer_count == 0:
        raise PresetError("Cannot save an empty document as a preset")

    data = document_to_dict(doc)
    meta = data["document"]
    layers = []
    for layer_data in data["layers"]:
        cleaned = dict(layer_data)
        cleaned.pop("id", None)   # ids are reassigned when the preset is applied
        layers.append(cleaned)

    return make_preset(
        name,
        pack=USER_PACK_ID,
        category=USER_CATEGORY,
        layers=layers,
        description=description,
        tags=tuple(tags),
        canvas_size=meta["canvas_size"],
        background=meta["background"],
        source="user",
    )


def build_user_pack(presets: Sequence[Preset], title: str = USER_CATEGORY) -> PresetPack:
    """Group user presets into a pack ready for to_dict() and writing to disk."""
    return PresetPack(
        id=USER_PACK_ID,
        title=title,
        presets=tuple(presets),
        source="user",
    )


def load_user_presets() -> tuple[list[PresetPack], list[Issue]]:
    """Read every user pack file. Bad files are returned as issues, not raised."""
    return load_pack_folder(USER_PRESET_DIR, tag="user")
