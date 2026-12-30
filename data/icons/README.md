# Application icon source

app_icon.icstudio is the editable source project for the application identity artwork. Generate platform icon resources with the Tauri CLI:

~~~bash
npm run icons
~~~

The generated PNG, ICO and ICNS files under src-tauri/icons are build artifacts and are intentionally ignored by Git. The Tauri bundle configuration consumes those generated resources.
