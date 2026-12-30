NPM ?= npm
CARGO ?= cargo
RUST_MANIFEST = src-tauri/Cargo.toml

.PHONY: help install dev web test test-web test-rust build icons fmt fmt-check lint clean

help:
	@echo "install    install the locked frontend dependencies"
	@echo "dev        run the Tauri desktop application"
	@echo "web        run the browser preview"
	@echo "test       run frontend and Rust tests"
	@echo "build      generate icons and build the native application"
	@echo "fmt-check  verify Rust formatting"
	@echo "lint       run frontend type-check/build and Rust Clippy"
	@echo "clean      remove generated frontend and Rust build output"

install:
	$(NPM) ci

dev:
	$(NPM) run tauri -- dev

web:
	$(NPM) run dev

test: test-web test-rust

test-web:
	$(NPM) test

test-rust:
	$(CARGO) test --manifest-path $(RUST_MANIFEST)

icons:
	$(NPM) run icons

build: icons
	$(NPM) run tauri -- build

fmt:
	$(CARGO) fmt --manifest-path $(RUST_MANIFEST) --all

fmt-check:
	$(CARGO) fmt --manifest-path $(RUST_MANIFEST) --all -- --check

lint:
	$(NPM) run build
	$(CARGO) clippy --manifest-path $(RUST_MANIFEST) --all-targets

clean:
	rm -rf dist .vite coverage src-tauri/target
