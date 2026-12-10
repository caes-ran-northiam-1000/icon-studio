set -euo pipefail

mkdir -p data/symbols/{shapes,arrows,status,objects,media,nature,tech,social,finance}

icon() {
    local path="$1"
    local inner="$2"
    printf '%s\n%s\n%s\n' \
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' \
        "  ${inner}" \
        '</svg>' > "data/symbols/${path}"
}

# shapes
icon shapes/star-outline.svg '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z"/>'
icon shapes/heart.svg '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor"/>'
icon shapes/circle-outline.svg '<circle cx="12" cy="12" r="8"/>'
icon shapes/triangle.svg '<path d="M12 4L21 19H3z" fill="currentColor"/>'
icon shapes/hexagon-outline.svg '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>'
icon shapes/diamond.svg '<path d="M12 3l9 9-9 9-9-9z" fill="currentColor"/>'

# arrows
icon arrows/arrow-right.svg '<path d="M5 12h14M13 6l6 6-6 6"/>'
icon arrows/arrow-up.svg '<path d="M12 19V5M6 11l6-6 6 6"/>'
icon arrows/chevron-right.svg '<path d="M9 6l6 6-6 6"/>'
icon arrows/refresh.svg '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4"/>'
icon arrows/share.svg '<path d="M12 3v12M8 7l4-4 4 4M5 13v6h14v-6"/>'

# status
icon status/bell.svg '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z M10 20a2 2 0 0 0 4 0"/>'
icon status/check-circle.svg '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>'
icon status/alert.svg '<path d="M12 4L22 20H2z"/><path d="M12 10v4M12 17v.5"/>'
icon status/info.svg '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.5"/>'
icon status/wifi.svg '<path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M9 17a5 5 0 0 1 6 0"/><circle cx="12" cy="20" r="1" fill="currentColor"/>'

# objects
icon objects/lock.svg '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
icon objects/search.svg '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>'
icon objects/camera.svg '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l1.5-2h5L16 7"/><circle cx="12" cy="13.5" r="3"/>'
icon objects/home.svg '<path d="M3 11l9-7 9 7v9H3z"/>'
icon objects/clock.svg '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
icon objects/mail.svg '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'
icon objects/cart.svg '<path d="M3 4h2l2.4 11h10.2L20 7H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>'

# media
icon media/play.svg '<path d="M8 5v14l11-7z" fill="currentColor"/>'
icon media/pause.svg '<path d="M8 5v14M16 5v14"/>'
icon media/music.svg '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="16" r="2"/>'

# nature
icon nature/leaf.svg '<path d="M5 19C5 9 11 5 20 4c0 9-4 15-13 15z"/><path d="M5 19l8-8"/>'
icon nature/sun.svg '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
icon nature/moon.svg '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="currentColor"/>'
icon nature/cloud.svg '<path d="M7 18a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 18 18z"/>'
icon nature/drop.svg '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z" fill="currentColor"/>'

# tech
icon tech/code.svg '<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>'
icon tech/terminal.svg '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 10l3 2-3 2M12 15h5"/>'
icon tech/cpu.svg '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>'

# social
icon social/chat.svg '<path d="M4 5h16v11H9l-5 4z"/>'
icon social/user.svg '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>'
icon social/bookmark.svg '<path d="M6 3h12v18l-6-4-6 4z"/>'

# finance
icon finance/coin.svg '<circle cx="12" cy="12" r="9"/><path d="M9 12h6"/>'
icon finance/tag.svg '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2" fill="currentColor"/>'


# Additional essentials (completes the 45-symbol collection)
icon shapes/squircle.svg '<rect x="3" y="3" width="18" height="18" rx="6"/>'
icon arrows/arrow-left.svg '<path d="M19 12H5M11 18l-6-6 6-6"/>'
icon status/close-circle.svg '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>'
icon objects/settings.svg '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 1.7-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2h-2.4v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1L8 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H6.7v-2.4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9L8 8.6l1.7-1.7.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.2h2.4v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.7 1.7-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2V14h-.2a1.7 1.7 0 0 0-1.5 1z"/>'
icon media/volume.svg '<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11"/>'
icon nature/flower.svg '<path d="M12 12c-4-1-5-5-2-7 2-1 4 1 2 7zm0 0c1-4 5-5 7-2 1 2-1 4-7 2zm0 0c4 1 5 5 2 7-2 1-4-1-2-7zm0 0c-1 4-5 5-7 2-1-2 1-4 7-2z"/><circle cx="12" cy="12" r="2" fill="currentColor"/>'

echo "Wrote $(find data/symbols -name '*.svg' | wc -l | tr -d ' ') symbols."
