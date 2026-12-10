"""Regenerate the JSON preset packs from the built-in Python packs.

Writes one file per built-in pack into data/presets/, using the same
PresetPack.to_dict() format the app reads. Each file is checked after it's
written, by reading it back through the real loader.

Use it when you'd rather edit presets as JSON. After the first run, the
JSON files are the source of truth: stop editing presets/*.py for these
packs, or the next regeneration overwrites your JSON changes.

Usage:
    python scripts/make_presets.py            # write files that changed
    python scripts/make_presets.py --check    # exit 1 if files are out of date
    python scripts/make_presets.py --dry-run  # print what would change
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from icon_studio.config import PRESET_DIR  # noqa: E402
from icon_studio.presets import BUILTIN_PACKS  # noqa: E402
from icon_studio.presets.loader import PresetError, read_pack_file  # noqa: E402


def render(pack) -> str:
    """The exact text written to disk: stable key order, two-space indent, final newline."""
    return json.dumps(pack.to_dict(), indent=2, ensure_ascii=False) + "\n"


def target_for(pack) -> Path:
    return PRESET_DIR / f"{pack.id}.json"


def verify(path: Path) -> None:
    """Read the file back through the app's loader. Raises if it's not usable."""
    pack, issues = read_pack_file(path, tag="json")
    errors = [i for i in issues if i.level == "error"]
    if errors:
        details = "; ".join(str(i) for i in errors)
        raise PresetError(f"{path.name} has invalid presets: {details}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true",
                      help="fail if any JSON file differs from the Python source")
    mode.add_argument("--dry-run", action="store_true",
                      help="show what would change without writing")
    args = parser.parse_args(argv)

    PRESET_DIR.mkdir(parents=True, exist_ok=True)
    stale: list[Path] = []

    for pack in BUILTIN_PACKS:
        path = target_for(pack)
        text = render(pack)
        current = path.read_text(encoding="utf-8") if path.is_file() else None
        if current == text:
            print(f"unchanged {path.relative_to(ROOT)}")
            continue

        stale.append(path)
        if args.check:
            print(f"out of date {path.relative_to(ROOT)}")
            continue
        if args.dry_run:
            print(f"would write {path.relative_to(ROOT)}")
            continue

        path.write_text(text, encoding="utf-8")
        verify(path)
        print(f"wrote {path.relative_to(ROOT)} ({len(pack.presets)} presets)")

    if args.check and stale:
        print("Run `python scripts/make_presets.py` to update the JSON files.",
              file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
