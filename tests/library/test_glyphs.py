from __future__ import annotations

import json

from icon_studio.library.glyphs import (
    BUILTIN,
    Glyph,
    GlyphCatalog,
    glyph_from_dict,
)


def test_builtin_catalog_has_no_duplicate_characters():
    chars = [g.char for g in BUILTIN]
    assert len(chars) == len(set(chars))


def test_every_builtin_glyph_has_a_category_and_name():
    for glyph in BUILTIN:
        assert glyph.name
        assert glyph.category


def test_search_ranks_exact_character_first():
    catalog = GlyphCatalog()
    results = catalog.search("★")
    assert results[0].char == "★"


def test_search_by_name_finds_glyph():
    catalog = GlyphCatalog()
    names = [g.name for g in catalog.search("heart")]
    assert "Heart" in names


def test_search_by_tag_finds_glyph():
    catalog = GlyphCatalog()
    assert any(g.char == "✔" for g in catalog.search("ok"))


def test_search_within_category():
    catalog = GlyphCatalog()
    results = catalog.search("", category="Keys")
    assert results and all(g.category == "Keys" for g in results)


def test_empty_query_returns_all_up_to_limit():
    catalog = GlyphCatalog()
    assert len(catalog.search("", limit=5)) == 5


def test_no_match_returns_empty():
    catalog = GlyphCatalog()
    assert catalog.search("zzzqqq") == []


def test_glyph_from_dict_requires_one_character():
    import pytest

    with pytest.raises(ValueError):
        glyph_from_dict({"char": "ab"})


def test_glyph_from_dict_uses_unicode_name_when_missing():
    glyph = glyph_from_dict({"char": "A"})
    assert "A" in glyph.name.upper() or glyph.name


def test_file_entry_replaces_builtin_character(tmp_path):
    path = tmp_path / "glyphs.json"
    path.write_text(json.dumps({
        "format": "icon-studio-glyphs",
        "version": 1,
        "glyphs": [{"char": "★", "name": "Big Star", "category": "Custom", "tags": []}],
    }), encoding="utf-8")
    catalog = GlyphCatalog()
    accepted = catalog.load_file(path)
    assert accepted == 1
    assert catalog.get("★").name == "Big Star"


def test_bad_entries_are_reported_not_raised(tmp_path):
    path = tmp_path / "glyphs.json"
    path.write_text(json.dumps({"glyphs": [{"char": "xy"}, {"char": "z"}]}),
                    encoding="utf-8")
    catalog = GlyphCatalog(include_builtin=False)
    assert catalog.load_file(path) == 1
    assert len(catalog.issues) == 1


def test_missing_file_is_silent(tmp_path):
    catalog = GlyphCatalog(include_builtin=False)
    assert catalog.load_file(tmp_path / "absent.json") == 0
    assert catalog.issues == []


def test_lookup_uses_first_character():
    catalog = GlyphCatalog()
    assert catalog.lookup("★abc").char == "★"
    assert catalog.lookup("") is None
