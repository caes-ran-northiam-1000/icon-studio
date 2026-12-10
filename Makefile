PYTHON ?= python3
PKG = src/icon_studio

.PHONY: help install run test lint format build clean

help:
	@echo "install   install package with dev extras"
	@echo "run       launch the app"
	@echo "test      run the test suite"
	@echo "lint      ruff and mypy checks"
	@echo "format    apply ruff formatting and fixes"
	@echo "build     bundle with PyInstaller"
	@echo "clean     remove build and cache output"

install:
	$(PYTHON) -m pip install -e ".[dev]"

run:
	$(PYTHON) -m icon_studio

test:
	QT_QPA_PLATFORM=offscreen $(PYTHON) -m pytest

lint:
	$(PYTHON) -m ruff check src tests
	$(PYTHON) -m mypy $(PKG)

format:
	$(PYTHON) -m ruff format src tests
	$(PYTHON) -m ruff check --fix src tests

build:
	$(PYTHON) -m PyInstaller packaging/icon_studio.spec --noconfirm

clean:
	rm -rf build dist .pytest_cache .ruff_cache .mypy_cache htmlcov .coverage
	find . -type d -name __pycache__ -prune -exec rm -rf {} +
