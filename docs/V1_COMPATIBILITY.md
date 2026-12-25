# Version 1 project compatibility

The Tauri/Rust loader intentionally reads the original `.icstudio` JSON format rather than forcing users through an eager file conversion.

## Compatibility mapping

| V1 JSON field | Rust model |
|---|---|
| `format`, `version` | Format identity and version validation |
| `document.name`, `author`, timestamps | Document metadata |
| `document.canvas_size` | Canvas dimensions |
| `document.background` | Optional fill |
| `selected` | Selected layer index |
| `layers[].id/name/visible/locked/opacity` | Layer identity and flags |
| `layers[].base.shape/fill/border/padding` | Base shape and style |
| `layers[].overlay` | Text, glyph, built-in symbol or file overlay |
| `layers[].effects.shadow` | Shadow values |
| `layers[].effects.transform` | Rotation, scale and offsets |

Missing optional fields use the same v1 defaults as the original application. Unknown fields are ignored by Serde, consistent with forward-tolerant loading. Projects with a version newer than the supported version are rejected rather than silently downgraded.

## Migration safety

Duplicate layer IDs are repaired when reading legacy projects. Values outside the documented schema are rejected with a user-visible error. Saving from the new application continues to write the v1 JSON shape until a separately versioned project package and migration path are ready.

## Known compatibility limitation

The legacy format allows some references to absolute external asset paths. The new asset workflow should encourage managed library imports and portable relative asset references. A future migration assistant should identify unresolved absolute references and offer to copy the files into the managed project asset folder before replacing them.
