# Preset packs

Built-in presets are versioned JSON resources under data/presets. They are the source of truth; there is no runtime code-generated preset collection.

## Pack format

Each pack is a UTF-8 JSON object with this structure:

~~~json
{
  "format": "icon-studio-presets",
  "version": 1,
  "pack": "minimal",
  "title": "Minimal",
  "presets": [
    {
      "name": "Paper Square",
      "description": "Off-white square, no effects.",
      "tags": ["light", "flat"],
      "layers": [
        {
          "name": "Paper Square",
          "visible": true,
          "locked": false,
          "opacity": 1.0,
          "base": {
            "shape": "square",
            "fill": { "color": "#FAFAF9" },
            "border": { "width": 0.0, "color": "#FFFFFF" },
            "padding": { "amount": 0.08 }
          },
          "overlay": { "kind": "none" },
          "effects": {
            "shadow": { "enabled": false },
            "transform": {
              "rotation": 0.0,
              "scale": 1.0,
              "offset_x": 0.0,
              "offset_y": 0.0
            }
          }
        }
      ]
    }
  ]
}
~~~

The layer structure follows the current project document contract. Omitted optional properties are supplied by the Rust document defaults when a preset is applied. Keep preset layers within the same validation limits as project layers.

## Add or update a built-in preset

1. Choose the appropriate JSON file in data/presets.
2. Add a unique, human-readable preset name, concise description, useful tags and one or more valid layer objects.
3. Keep the pack identity and version fields intact.
4. Run npm test, cargo test --manifest-path src-tauri/Cargo.toml and npm run build.
5. Open the preset in the desktop app and inspect its rendered result before merging.

The native catalog loader accepts pack format icon-studio-presets, reads its pack/title metadata and returns the preset entries to the frontend. Presets are sorted by category and name.

## User presets

User-created presets are saved locally by the Rust session service under application data. They are loaded alongside the packaged JSON packs and can be deleted from the app. They are not written into the repository's built-in preset files.

## Design guidance

- Prefer focused presets that demonstrate one visual idea.
- Keep names descriptive and avoid duplicate names within a pack.
- Use stable colors, ordered gradient stops and valid shape/overlay kinds.
- Avoid references to temporary files or absolute user paths.
- Preserve Iconify attribution for imported third-party assets; preset metadata does not replace the asset's licence record.
