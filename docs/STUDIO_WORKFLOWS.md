# Studio workflows

Open **Studio tools** in the top bar to access the six workspaces. **Export** opens the export workspace directly.

## Vector tools

Select multiple shape layers with Shift or Command/Ctrl and open Vector tools. Union, Subtract, Intersect and Exclude replace the selected shapes with the result. Subtract uses the bottom layer as its subject. Clip with top shape keeps the mask layer hidden and applies its geometry to the subject. Remove clip removes the clipping geometry. Align centers works on the selected layers. Use Undo to revert edits.

Boolean operations approximate curves with polygons. The resulting path can be edited with the path editor. Operations currently apply to shape layers without group membership.

## Icon families

Start with a master artboard, enter sizes and choose styles in Icon families. Create family generates variant artboards. Edit the master and use Sync variants to propagate changes. On a variant, select a layer and mark it as an override to preserve its local edits during sync. Unlink family leaves the artboards in the project.

## Projects

Save portable project produces an .icstudio file containing the document, linked images and component definitions. Open it using the normal Open action. Font names are recorded as dependencies; font files are not included. Named versions are stored locally and can be restored from Projects. The Compare view shows current/snapshot artwork and stable-ID added, removed and modified layers, groups, artboards and document fields. Restore layer, group, artboard or selected document fields independently; operations preserve unrelated edits and repair group membership, and can be undone. Full snapshot restore remains available when you need the complete historical document. For a three-way merge, choose a saved common base version and an incoming snapshot. The preview combines independent changes, lists same-field and delete-versus-modify conflicts, and requires an explicit local/incoming choice for every conflict. A pre-merge safety snapshot is saved before Apply.

## Library

Save a selection as a reusable component, insert linked instances, and use Update linked instances after editing a component. Browse starters and local assets or import an image. The asset library supports category/type filtering, name/size/type sorting, multi-selection, bounded pagination (25/50/100 rows per page), page-scoped selection with selections retained across pages, and bulk category/tag updates. Search or filter changes return the asset list to its first page. Bulk edits report how many items were updated if an individual metadata write fails. The desktop app maintains a local SQLite asset index with content hashes and metadata. Browser imports and versions use local browser storage. The Library also contains **Shared color styles**: create a solid fill or stroke style from the selected layer, rename/recolor it, apply it to selected layers (including artboard layers), unlink a layer without changing its current appearance, or delete the style. Linked colors update across the document when the style changes. Editing a linked color directly detaches only that layer. Style definitions and links are saved with the project and participate in comparison and three-way merge; these are project-level styles rather than installation-wide swatches. The Library also contains **Shared color styles**: create a solid fill or stroke style from the selected layer, rename/recolor it, apply it to selected layers (including artboard layers), unlink a layer without changing its current appearance, or delete the style. Linked fill/stroke colors update when the style changes. Editing a linked color directly detaches that layer so it can diverge intentionally. Styles are document metadata and travel with project save, portable packages, comparison and three-way merge; they are not external installation-wide swatches.

## Export studio

Choose a profile, output filename, formats, sizes and whether to export all artboards. Save the current configuration as a versioned export recipe and reuse it across projects. Recipes retain format and size choices, artboard scope and conflict handling. Family exports can use each artboard's own size. Desktop exports write files and a manifest to a selected folder, with rename, skip and overwrite conflict options. During a batch, use **Cancel export** to stop future artboard/format/size work; completed files are kept and the manifest records that the job was cancelled. Browser exports download a ZIP containing SVG/PNG files and a manifest; cancellation checkpoints discard the incomplete ZIP instead of downloading a partial archive. ICO and ICNS export require the desktop app. The export workspace currently runs one job at a time; a persistent multi-job queue and per-item retry are still future work. Recent export history stores the document fingerprint, recipe/settings, timestamp, output location and per-file results locally. **Rerun current document** reapplies the recorded settings to the currently open artwork after an explicit confirmation. The original artwork snapshot is not archived, so history identifies the exact input by fingerprint but cannot reconstruct it on its own.

## Development

Run `npm run build` and `npm test` for the web application. Run `cargo test --manifest-path src-tauri/Cargo.toml --lib` for the native library. The browser preview and desktop renderer share the document format, with native rendering used for desktop export.

## Command palette and shortcuts

Use **Commands** in the title bar or press **Shift + Ctrl/Command + P** to search actions. The palette supports keyboard navigation, explains disabled actions, remembers recent commands for the current session and returns focus to the editor when closed.

Open **Settings → Shortcuts** to record a new shortcut. Conflicts are rejected before saving. Reset all restores the default registry. User bindings are stored in a versioned settings envelope; older unversioned settings remain readable. Standard text-field shortcuts remain browser/native editing behavior.

## Guides and snapping

Use **+ Vertical** or **+ Horizontal** in the guide bar above the canvas. Drag a guide to reposition it, double-click it or use its guide-bar chip to lock/unlock it, and remove it with the adjacent × control. Focus a guide and use the arrow keys for one-pixel keyboard movement. Guide positions are normalized to the artboard, persisted with the v2 document, and do not appear in artwork exports. **Settings → Canvas → Snap to document guides** controls guide snapping; hold Option/Alt while dragging to bypass all snapping.

## Path node editing

For supported absolute SVG M, L, C and Z paths, choose a node type (Corner, Smooth or Symmetric), split a selected segment, reverse the path direction, or open/close it. Smooth handles remain collinear while retaining the opposite handle's length; symmetric handles mirror with equal lengths; corner handles move independently. Bézier editing supports up to 512 nodes. The legacy polygon helper remains intentionally limited to 32 points.

## Quality and optical review

Open the **Quality** workspace to inspect off-canvas geometry, very small details, low-contrast solid fills and outlier stroke weights. Adjust the four project-specific thresholds for contrast, small-detail size, allowed canvas overflow and stroke variance. These checks are advisory; dismissals and thresholds are stored per project and no check changes artwork. The **Studio tools → Size inspection** section shows previews at common intrinsic SVG sizes on light, dark, transparent and custom backgrounds. The desktop view also includes a browser/native-renderer comparison surface and a difference-blend overlay. Visual comparison is for review and is not a numeric pixel-diff certification.

## Browser recovery

The browser workspace saves a versioned recovery snapshot at the configured autosave interval. IndexedDB is preferred; a localStorage fallback is used when IndexedDB is unavailable. On the next launch, a recovery candidate is shown with an artwork preview, document name, save time, layer count and artboard count. Choose **Restore snapshot** to continue or **Discard recovery** to start clean. Discarding is explicit and does not change the downloaded project files. Saving a project or creating a new project clears the recovery snapshot.


## Review annotations

Open **Review** from the title bar or Studio tools to add a comment to the selected layer or active artboard. Layer comments keep the stable layer ID and follow the layer's current canvas bounds. Numbered pins appear on the active artboard; select a pin or a comment to return to its target. Resolve/reopen and delete comments in the Review panel. If a referenced layer is deleted, the comment remains as an orphan and can be reattached to a selected replacement layer. If the anchor artboard is deleted, the comment can be moved to the active artboard. Review annotations are project metadata and are excluded from SVG/PNG artwork exports.


## Stroke miter control

The stroke inspector exposes a miter limit from 1 to 20. Both browser SVG preview and native Rust rendering use the same saved value. Existing v1/v2 projects that do not contain this field continue to use 4; invalid values are rejected during native document validation.

## Color-vision inspection

In Studio tools → Size inspection, choose a protanopia, deuteranopia, tritanopia or monochromacy simulation. The transformation is an approximate visual review aid applied to the preview SVG colors; it does not write to the document or modify any exported artwork. It currently recolors explicit hexadecimal SVG colors and is not an ICC or color-managed proof.


## Editable SVG import

Importing an SVG offers an editable conversion path. Supported elements include paths using absolute M/L/C/Z commands, rectangles, circles, ellipses, lines, polygons and polylines. The importer maps the source viewBox to the 512px document canvas, retains simple group transforms, inline fill/stroke styles and basic linear/radial gradients, and reports unsupported elements or transforms. The original SVG is retained in the asset library and attached as a hidden fallback layer so users can reveal it for reference. Text, filters, masks, CSS stylesheets, external resources, skew/non-uniform transforms and extended/relative path commands are not converted in this pass.
