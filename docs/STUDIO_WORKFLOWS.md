# Studio workflows

Open **Studio tools** in the top bar to access the five workspaces. **Export** opens the export workspace directly.

## Vector tools

Select multiple shape layers with Shift or Command/Ctrl and open Vector tools. Union, Subtract, Intersect and Exclude replace the selected shapes with the result. Subtract uses the bottom layer as its subject. Clip with top shape keeps the mask layer hidden and applies its geometry to the subject. Remove clip removes the clipping geometry. Align centers works on the selected layers. Use Undo to revert edits.

Boolean operations approximate curves with polygons. The resulting path can be edited with the path editor. Operations currently apply to shape layers without group membership.

## Icon families

Start with a master artboard, enter sizes and choose styles in Icon families. Create family generates variant artboards. Edit the master and use Sync variants to propagate changes. On a variant, select a layer and mark it as an override to preserve its local edits during sync. Unlink family leaves the artboards in the project.

## Projects

Save portable project produces an .icstudio file containing the document, linked images and component definitions. Open it using the normal Open action. Font names are recorded as dependencies; font files are not included. Named versions are stored locally and can be restored from Projects. Restoring can be undone.

## Library

Save a selection as a reusable component, insert linked instances, and use Update linked instances after editing a component. Browse starters and local assets or import an image. The desktop app maintains a local SQLite asset index with content hashes and metadata. Browser imports and versions use local browser storage.

## Export studio

Choose a profile, formats, sizes and whether to export all artboards. Family exports can use each artboard's own size. Desktop exports write files and a manifest to a selected folder, with rename, skip and overwrite conflict options. Browser exports download a ZIP containing SVG/PNG files and a manifest. ICO and ICNS export require the desktop app.

## Development

Run `npm run build` and `npm test` for the web application. Run `cargo test --manifest-path src-tauri/Cargo.toml --lib` for the native library. The browser preview and desktop renderer share the document format, with native rendering used for desktop export.
