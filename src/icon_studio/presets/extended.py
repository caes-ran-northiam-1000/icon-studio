"""Extended presets: fourteen more categories, built from compact rows.

Each row is:
    (name, description, tags, shape, colour, second colour or None, overlay)

A second colour makes a gradient with a drop shadow. None means a flat fill.
Overlays come from the helpers in presets/loader.py, or None for no overlay.
"""

from __future__ import annotations

from .loader import (
    PresetPack,
    drop_shadow,
    glyph,
    gradient,
    layer,
    make_preset,
    solid,
    symbol,
    text,
)


def _build(pack_id: str, title: str, rows) -> PresetPack:
    presets = []
    for name, desc, tags, shape, c1, c2, overlay in rows:
        presets.append(make_preset(
            name,
            pack=pack_id,
            category=title,
            description=desc,
            tags=tags,
            layers=[layer(
                name,
                shape=shape,
                fill=gradient(c1, c2) if c2 else solid(c1),
                shadow=drop_shadow() if c2 else None,
                overlay=overlay,
            )],
        ))
    return PresetPack(id=pack_id, title=title, presets=tuple(presets))


GRADIENTS = (
    ("Sunset Glow", "Orange to pink squircle.", ("gradient", "warm"), "squircle", "#FB923C", "#EC4899", None),
    ("Ocean Deep", "Cyan to navy rounded tile.", ("gradient", "cool"), "rounded", "#22D3EE", "#1E3A8A", None),
    ("Aurora", "Green to violet circle.", ("gradient", "aurora"), "circle", "#34D399", "#7C3AED", None),
    ("Ember", "Yellow to red diamond.", ("gradient", "warm"), "diamond", "#FDE047", "#DC2626", None),
    ("Forest Hex", "Lime to forest hexagon.", ("gradient", "green"), "hexagon", "#A3E635", "#166534", None),
    ("Midnight Square", "Indigo to black square.", ("gradient", "dark"), "square", "#4F46E5", "#0B0F1A", None),
    ("Candy Badge", "Pink to amber badge.", ("gradient", "playful"), "badge", "#F9A8D4", "#F59E0B", None),
    ("Glacier", "Ice blue to white circle.", ("gradient", "light"), "circle", "#E0F2FE", "#38BDF8", None),
)

MINIMAL = (
    ("Paper Square", "Off-white square, no effects.", ("light", "flat"), "square", "#FAFAF9", None, None),
    ("Ink Dot", "Black solid circle.", ("dark", "flat"), "circle", "#111111", None, None),
    ("Stone Tile", "Warm grey rounded tile.", ("neutral", "flat"), "rounded", "#78716C", None, None),
    ("Sky Circle", "Light blue circle.", ("light", "flat"), "circle", "#BAE6FD", None, None),
    ("Mint Squircle", "Pale mint squircle.", ("light", "flat"), "squircle", "#CCFBF1", None, None),
    ("Sand Hex", "Sand hexagon.", ("neutral", "flat"), "hexagon", "#E7E5E4", None, None),
    ("Charcoal Badge", "Charcoal scalloped badge.", ("dark", "flat"), "badge", "#27272A", None, None),
    ("Blank Tile", "Plain white tile for a custom overlay.", ("base", "blank"), "rounded", "#FFFFFF", None, None),
)

DARK_MODE = (
    ("Night Tile", "Near-black tile with a soft moon.", ("dark", "moon"), "rounded", "#0F172A", None, glyph("☾", "#E2E8F0")),
    ("Obsidian Square", "Black square with a violet sparkle.", ("dark", "ai"), "square", "#09090B", None, symbol("sparkle", "#A78BFA")),
    ("Graphite Circle", "Graphite disc with a cyan dot.", ("dark", "status"), "circle", "#1F2937", None, symbol("dot", "#22D3EE")),
    ("Carbon Squircle", "Carbon squircle, plain.", ("dark", "flat"), "squircle", "#111827", None, None),
    ("Dusk Gradient", "Dark violet to navy tile.", ("dark", "gradient"), "rounded", "#312E81", "#0F172A", None),
    ("Ink Hex", "Dark hexagon with white text.", ("dark", "letter"), "hexagon", "#18181B", None, text("Ink", "#FFFFFF", scale=0.3)),
    ("Shadow Star", "Dark star.", ("dark", "favorite"), "star", "#1E293B", None, None),
    ("Terminal Tile", "Black tile with a green prompt.", ("dark", "developer"), "rounded", "#0A0A0A", None, text(">_", "#22C55E")),
)

NOTES = (
    ("Quill", "Cream tile with a pencil.", ("notes", "write"), "rounded", "#FEF3C7", None, glyph("✎", "#92400E")),
    ("Notepad", "Yellow notepad with a check.", ("notes", "todo"), "rounded", "#FDE68A", None, symbol("check", "#78350F")),
    ("Journal", "Brown tile with a J.", ("notes", "journal"), "rounded", "#7C2D12", None, text("J", "#FEF3C7")),
    ("Sticky Note", "Yellow square with a plus.", ("notes", "add"), "square", "#FEF08A", None, symbol("plus", "#854D0E")),
    ("Markdown", "Slate tile with M and an arrow.", ("notes", "markdown"), "rounded", "#334155", None, text("M↓", "#E2E8F0")),
    ("Bookmark", "Red flag bookmark.", ("notes", "bookmark"), "rounded", "#EF4444", None, glyph("⚑", "#FFFFFF")),
    ("Outline Note", "White tile with a dash.", ("notes", "minimal"), "rounded", "#FFFFFF", None, symbol("minus", "#334155")),
    ("Pen Gradient", "Indigo gradient with a pencil.", ("notes", "gradient"), "rounded", "#818CF8", "#4338CA", glyph("✎", "#FFFFFF")),
)

PRODUCTIVITY = (
    ("Checklist", "Green tile with a check.", ("tasks", "done"), "rounded", "#22C55E", "#15803D", symbol("check", "#FFFFFF")),
    ("Calendar", "Rose tile with a date.", ("calendar", "date"), "rounded", "#F43F5E", None, text("31", "#FFFFFF")),
    ("Timer", "Orange circle with a bolt.", ("time", "focus"), "circle", "#FB923C", None, glyph("⚡", "#FFFFFF")),
    ("Inbox", "Blue tile with an envelope.", ("mail", "inbox"), "rounded", "#3B82F6", None, glyph("✉", "#FFFFFF")),
    ("Kanban", "Violet tile with a plus.", ("board", "add"), "rounded", "#8B5CF6", None, symbol("plus", "#FFFFFF")),
    ("Search", "Slate circle with a magnifier.", ("find", "search"), "circle", "#475569", None, glyph("⌕", "#FFFFFF")),
    ("Rocket", "Indigo diamond with a sparkle.", ("launch", "ai"), "diamond", "#6366F1", None, symbol("sparkle", "#FDE68A")),
    ("Close Button", "Rose hexagon with a cross.", ("goal", "close"), "hexagon", "#E11D48", None, symbol("cross", "#FFFFFF")),
)

MEDIA = (
    ("Play Button", "Red circle with a play triangle.", ("video", "play"), "circle", "#EF4444", None, glyph("▶", "#FFFFFF")),
    ("Music Note", "Pink tile with a beamed note.", ("music", "audio"), "rounded", "#F472B6", "#DB2777", glyph("♫", "#FFFFFF")),
    ("Podcast", "Purple circle with a note.", ("audio", "podcast"), "circle", "#A855F7", None, glyph("♪", "#FFFFFF")),
    ("Camera Tile", "Charcoal tile with a red dot.", ("photo", "camera"), "rounded", "#374151", None, symbol("dot", "#F87171")),
    ("Film Frame", "Black squircle with a sparkle.", ("video", "film"), "squircle", "#0F0F10", None, symbol("sparkle", "#FFFFFF")),
    ("Equalizer", "Teal tile with EQ.", ("audio", "eq"), "rounded", "#14B8A6", "#0D9488", text("EQ", "#FFFFFF")),
    ("Record", "Red dot on a dark disc.", ("record", "live"), "circle", "#18181B", None, symbol("dot", "#EF4444")),
)

NATURE = (
    ("Leaf", "Green squircle with a sparkle.", ("plant", "eco"), "squircle", "#4ADE80", "#15803D", symbol("sparkle", "#FFFFFF")),
    ("Sunrise", "Gold circle with a sun.", ("weather", "day"), "circle", "#FDE047", "#F97316", glyph("☀", "#FFFFFF")),
    ("Moonlight", "Deep blue circle with a moon.", ("weather", "night"), "circle", "#1E3A8A", "#312E81", glyph("☾", "#FDE68A")),
    ("Rain", "Slate tile with an umbrella.", ("weather", "rain"), "rounded", "#64748B", "#334155", glyph("☂", "#FFFFFF")),
    ("Snow", "Ice squircle with a snowflake.", ("weather", "winter"), "squircle", "#BAE6FD", "#0EA5E9", glyph("❄", "#FFFFFF")),
    ("Storm", "Dark badge with a bolt.", ("weather", "storm"), "badge", "#1E293B", "#4C1D95", glyph("⚡", "#FDE047")),
    ("Water", "Aqua circle with a dot.", ("water", "eco"), "circle", "#67E8F9", "#0891B2", symbol("dot", "#FFFFFF")),
    ("Mountain", "Slate diamond for outdoor apps.", ("outdoor", "peak"), "diamond", "#94A3B8", "#475569", None),
)

COMMERCE = (
    ("Price Tag", "Amber diamond with a dollar sign.", ("money", "sale"), "diamond", "#FCD34D", "#F59E0B", text("$", "#78350F")),
    ("Cart", "Blue tile with a plus.", ("shop", "cart"), "rounded", "#60A5FA", "#2563EB", symbol("plus", "#FFFFFF")),
    ("Gift", "Rose badge with a star.", ("gift", "offer"), "badge", "#FB7185", "#E11D48", glyph("★", "#FFFFFF")),
    ("Coin", "Gold circle with a cent sign.", ("money", "coin"), "circle", "#FDE68A", "#D97706", text("¢", "#78350F")),
    ("Receipt", "White square with a green check.", ("order", "done"), "square", "#FFFFFF", None, symbol("check", "#16A34A")),
    ("Sale Star", "Red star with a percent sign.", ("sale", "promo"), "star", "#EF4444", None, text("%", "#FFFFFF")),
    ("Wallet", "Brown tile with a gold dot.", ("money", "wallet"), "rounded", "#92400E", None, symbol("dot", "#FCD34D")),
    ("Store", "Teal hexagon with an S.", ("shop", "brand"), "hexagon", "#14B8A6", "#0F766E", text("S", "#FFFFFF")),
)

SOCIAL = (
    ("Chat Bubble", "Blue squircle with a dot.", ("chat", "message"), "squircle", "#38BDF8", "#2563EB", symbol("dot", "#FFFFFF")),
    ("Heart Circle", "Pink circle with a heart.", ("like", "favorite"), "circle", "#FB7185", None, glyph("♥", "#FFFFFF")),
    ("Star Rating", "Gold star for ratings.", ("rating", "favorite"), "star", "#FDE68A", "#F59E0B", None),
    ("Follow", "Violet tile with a plus.", ("user", "follow"), "rounded", "#A78BFA", "#7C3AED", symbol("plus", "#FFFFFF")),
    ("Share", "Green circle with an arrow.", ("share", "forward"), "circle", "#4ADE80", None, glyph("➜", "#FFFFFF")),
    ("Notification", "Red circle with a dot.", ("alert", "badge"), "circle", "#EF4444", None, symbol("dot", "#FFFFFF")),
    ("Community", "Teal tile with CO.", ("group", "team"), "rounded", "#2DD4BF", "#0D9488", text("CO", "#FFFFFF")),
    ("Verified", "Blue badge with a check.", ("verified", "trust"), "badge", "#3B82F6", None, symbol("check", "#FFFFFF")),
)

HEALTH = (
    ("Heartbeat", "Red tile with a heart.", ("heart", "care"), "rounded", "#F87171", "#DC2626", glyph("♥", "#FFFFFF")),
    ("Water Goal", "Cyan circle with a dot.", ("water", "hydration"), "circle", "#22D3EE", "#0284C7", symbol("dot", "#FFFFFF")),
    ("Steps", "Green squircle with a plus.", ("fitness", "steps"), "squircle", "#4ADE80", "#16A34A", symbol("plus", "#FFFFFF")),
    ("Sleep", "Indigo circle with a moon.", ("sleep", "night"), "circle", "#818CF8", "#3730A3", glyph("☾", "#FFFFFF")),
    ("Focus", "Lavender hexagon with a check.", ("focus", "calm"), "hexagon", "#C4B5FD", "#7C3AED", symbol("check", "#FFFFFF")),
    ("Medical Cross", "White tile with a red plus.", ("medical", "care"), "rounded", "#FFFFFF", None, symbol("plus", "#DC2626")),
    ("Pulse", "Dark tile with a green dot.", ("vitals", "monitor"), "rounded", "#0F172A", None, symbol("dot", "#34D399")),
    ("Balance", "Sage circle with a minus.", ("balance", "calm"), "circle", "#A7F3D0", None, symbol("minus", "#065F46")),
)

DEVELOPER = (
    ("Terminal", "Black tile with a prompt.", ("cli", "shell"), "rounded", "#111827", None, text(">_", "#34D399")),
    ("Code Brackets", "Slate squircle with angle brackets.", ("code", "editor"), "squircle", "#1E293B", None, text("</>", "#E2E8F0")),
    ("Git Branch", "Orange square with a dot.", ("git", "branch"), "square", "#F97316", None, symbol("dot", "#FFFFFF")),
    ("Bug Report", "Amber diamond with a flag.", ("bug", "issue"), "diamond", "#FBBF24", None, glyph("⚑", "#7C2D12")),
    ("Build Pass", "Green circle with a check.", ("build", "ci"), "circle", "#16A34A", None, symbol("check", "#FFFFFF")),
    ("Build Fail", "Dark red circle with a cross.", ("build", "ci"), "circle", "#B91C1C", None, symbol("cross", "#FFFFFF")),
    ("API", "Blue hexagon with API.", ("api", "endpoint"), "hexagon", "#60A5FA", "#1D4ED8", text("API", "#FFFFFF")),
    ("Database", "Teal tile with DB.", ("data", "storage"), "rounded", "#2DD4BF", "#0F766E", text("DB", "#FFFFFF")),
)

SECURITY = (
    ("Padlock", "Slate tile with a gold dot.", ("lock", "secure"), "rounded", "#475569", "#1E293B", symbol("dot", "#FCD34D")),
    ("Shield", "Blue badge with a check.", ("shield", "protect"), "badge", "#3B82F6", "#1E40AF", symbol("check", "#FFFFFF")),
    ("Key", "Gold circle with a bar.", ("key", "access"), "circle", "#FCD34D", "#B45309", symbol("minus", "#78350F")),
    ("Firewall", "Red hexagon with a cross.", ("firewall", "block"), "hexagon", "#F87171", "#B91C1C", symbol("cross", "#FFFFFF")),
    ("Fingerprint", "Violet circle with a sparkle.", ("biometric", "id"), "circle", "#C4B5FD", "#6D28D9", symbol("sparkle", "#FFFFFF")),
    ("Vault", "Charcoal square with a grey dot.", ("vault", "storage"), "square", "#27272A", None, symbol("dot", "#A1A1AA")),
    ("Alert Shield", "Amber badge with a warning.", ("alert", "risk"), "badge", "#FBBF24", "#D97706", glyph("⚠", "#78350F")),
    ("Scan", "Dark squircle with a magnifier.", ("scan", "audit"), "squircle", "#0F172A", None, glyph("⌕", "#38BDF8")),
)

EDUCATION = (
    ("Textbook", "Navy tile with a pencil.", ("study", "book"), "rounded", "#1E3A8A", None, glyph("✏", "#FDE68A")),
    ("Graduate", "Gold badge with a star.", ("degree", "award"), "badge", "#FACC15", "#CA8A04", glyph("★", "#422006")),
    ("Lesson", "Green square with a check.", ("lesson", "done"), "square", "#86EFAC", "#22C55E", symbol("check", "#14532D")),
    ("Quiz", "Purple circle with a question mark.", ("quiz", "test"), "circle", "#C084FC", "#7E22CE", text("?", "#FFFFFF")),
    ("Flashcard", "White tile with a plus.", ("cards", "memory"), "rounded", "#FFFFFF", None, symbol("plus", "#4F46E5")),
    ("Atom", "Teal circle with a sparkle.", ("science", "physics"), "circle", "#5EEAD4", "#0F766E", symbol("sparkle", "#FFFFFF")),
    ("Globe", "Blue circle with a dot.", ("geography", "world"), "circle", "#60A5FA", "#1D4ED8", symbol("dot", "#FFFFFF")),
    ("Lab Flask", "Cyan hexagon with a dot.", ("chemistry", "lab"), "hexagon", "#67E8F9", "#0E7490", symbol("dot", "#FFFFFF")),
)

GAMES = (
    ("Level Up", "Gold star with a bolt.", ("game", "level"), "star", "#FDE047", "#EAB308", glyph("⚡", "#422006")),
    ("Dice", "White tile with a dot.", ("game", "dice"), "rounded", "#FFFFFF", None, symbol("dot", "#1F2937")),
    ("Controller", "Indigo tile with a plus.", ("game", "controller"), "rounded", "#4F46E5", "#312E81", symbol("plus", "#FFFFFF")),
    ("Trophy", "Gold badge with a star.", ("award", "win"), "badge", "#FDE047", "#F59E0B", glyph("★", "#78350F")),
    ("Power Up", "Purple diamond with a sparkle.", ("boost", "magic"), "diamond", "#E879F9", "#9333EA", symbol("sparkle", "#FFFFFF")),
    ("Pixel Heart", "Red square with a heart.", ("retro", "love"), "square", "#F43F5E", None, glyph("♥", "#FFFFFF")),
    ("Joystick", "Dark circle with a pink minus.", ("game", "arcade"), "circle", "#1F2937", None, symbol("minus", "#F472B6")),
    ("Checkpoint", "Green diamond with a check.", ("progress", "save"), "diamond", "#4ADE80", "#16A34A", symbol("check", "#FFFFFF")),
)


PACKS = (
    _build("gradients", "Gradients", GRADIENTS),
    _build("minimal", "Minimal", MINIMAL),
    _build("dark-mode", "Dark Mode", DARK_MODE),
    _build("notes", "Notes & Writing", NOTES),
    _build("productivity", "Productivity", PRODUCTIVITY),
    _build("media", "Media", MEDIA),
    _build("nature", "Nature & Weather", NATURE),
    _build("commerce", "Commerce", COMMERCE),
    _build("social", "Social", SOCIAL),
    _build("health", "Health & Fitness", HEALTH),
    _build("developer", "Developer", DEVELOPER),
    _build("security", "Security", SECURITY),
    _build("education", "Education", EDUCATION),
    _build("games", "Games", GAMES),
)
