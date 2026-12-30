# Contributing

Icon Studio uses one supported stack: **Tauri 2, Rust, React, TypeScript and Vite**. Changes should preserve the explicit frontend/native boundary and keep document rules in the Rust domain layer where possible.

## Setup

Requirements: Node.js 20+, npm, Rust stable, and the platform prerequisites for Tauri 2.

~~~bash
npm ci
npm run icons
npm run tauri -- dev
~~~

## Daily commands

| Command | Purpose |
|---|---|
| npm run dev | Run the Vite frontend in browser preview mode. |
| npm run tauri -- dev | Run the native desktop application. |
| npm test | Run frontend unit tests. |
| npm run build | Type-check and create the production frontend. |
| cargo test --manifest-path src-tauri/Cargo.toml | Run Rust domain, storage, renderer and command tests. |
| cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check | Verify Rust formatting. |
| cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets | Run Rust lint checks. |
| npm run tauri -- build | Build the native bundle for the current platform. |

npm run icons generates the platform icon resources from src-tauri/icons/icon.svg.

## Architecture

- src/contracts.ts is the shared TypeScript-side document contract and starter document.
- src/lib/bridge.ts contains the typed Tauri command boundary. Native filesystem access belongs in Rust commands, not the webview.
- src/App.tsx composes the editing workspace and coordinates transient UI state.
- src/lib/ contains pure frontend transformations and preview helpers that can be unit-tested independently.
- src-tauri/src/model.rs owns canonical document types, migration and validation.
- src-tauri/src/render.rs owns scene generation and export rendering.
- src-tauri/src/storage.rs and session.rs own project and app-data persistence.
- src-tauri/src/commands.rs exposes explicit Tauri IPC commands. Keep the capability surface narrow.

## Making a change

1. Identify the owning layer before editing.
2. Add a regression test for every behaviour fix where practical.
3. Keep frontend/backend contract changes coordinated in the same commit.
4. Run frontend tests and build, Rust tests, formatting and Clippy.
5. Update the relevant architecture or file-format documentation.
6. Verify the desktop build on the platform the change affects.

## Adding a document field

Update the Rust serde model, defaults, validation, renderer/export behavior and compatibility migration. Update the corresponding TypeScript contract and UI controls. Add a v1 fixture test and a v2 serialization/round-trip test where relevant. Do not bump the project format unless existing documents would otherwise be misread.

## Security

Treat project files, imported assets and Iconify responses as untrusted input. Validate document limits and path syntax in Rust. Imported assets must remain under the managed asset directory; SVG content must pass the sanitizer before rendering. Never add unrestricted filesystem or shell permissions to the webview capability.

## Code style

Keep functions focused, avoid hidden cross-layer coupling and prefer pure helpers for transformation logic. Comments should explain constraints and intent. Never add a second runtime or reintroduce legacy Python build/test dependencies.

## License

Contributions are released under the MIT license. Imported Iconify assets keep their upstream licences and attribution requirements.
