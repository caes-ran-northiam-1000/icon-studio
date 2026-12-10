"""PyInstaller build helper: bundle the app, then check the result.

Steps:
    1. Clean previous build output.
    2. Regenerate the app icons (build_icons.py) and preset JSON (make_presets.py).
    3. Run PyInstaller with packaging/icon_studio.spec.
    4. Smoke-test the bundle: it must start, print its version, and exit.

Usage:
    python scripts/package.py                 # full build for this platform
    python scripts/package.py --skip-icons    # reuse existing icons
    python scripts/package.py --clean-only    # just remove build output
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "packaging" / "icon_studio.spec"
BUILD_DIR = ROOT / "build"
DIST_DIR = ROOT / "dist"
SCRIPTS = ROOT / "scripts"


def _run(cmd: list[str], *, env: dict[str, str] | None = None) -> None:
    print("+", " ".join(str(part) for part in cmd), flush=True)
    result = subprocess.run(cmd, cwd=ROOT, env=env, check=False)
    if result.returncode != 0:
        raise SystemExit(f"command failed with exit code {result.returncode}")


def clean() -> None:
    for folder in (BUILD_DIR, DIST_DIR):
        if folder.exists():
            shutil.rmtree(folder)
            print(f"removed {folder.relative_to(ROOT)}")


def regenerate() -> None:
    _run([sys.executable, str(SCRIPTS / "make_presets.py")])
    _run([sys.executable, str(SCRIPTS / "build_icons.py")])


def bundle() -> Path:
    _run([sys.executable, "-m", "PyInstaller", str(SPEC), "--noconfirm",
          "--distpath", str(DIST_DIR), "--workpath", str(BUILD_DIR)])
    return _bundle_path()


def _bundle_path() -> Path:
    name = "Icon Studio"
    if sys.platform == "darwin":
        app = DIST_DIR / f"{name}.app"
        if app.exists():
            return app
    folder_name = "Icon Studio" if sys.platform.startswith("win") else "icon-studio"
    executable_name = "Icon Studio.exe" if sys.platform.startswith("win") else "icon-studio"
    exe = DIST_DIR / folder_name / executable_name
    if not exe.is_file():
        raise SystemExit(f"bundle executable not found: {exe.relative_to(ROOT)}")
    return exe


def smoke_test(bundle: Path) -> None:
    """Run the bundle with --version. It must print the version and exit cleanly."""
    if bundle.suffix == ".app":
        executable = bundle / "Contents" / "MacOS" / "icon-studio"
    else:
        executable = bundle
    result = subprocess.run(
        [str(executable), "--version"],
        capture_output=True, text=True, timeout=60, check=False,
    )
    output = (result.stdout + result.stderr).strip()
    if result.returncode != 0 or "icon-studio" not in output:
        raise SystemExit(f"smoke test failed (exit {result.returncode}):\n{output}")
    print(f"smoke test passed: {output}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--skip-icons", action="store_true",
                        help="don't regenerate icons or preset JSON")
    parser.add_argument("--clean-only", action="store_true",
                        help="remove build/ and dist/, then stop")
    args = parser.parse_args(argv)

    clean()
    if args.clean_only:
        return 0

    if not args.skip_icons:
        regenerate()

    if not SPEC.is_file():
        raise SystemExit(f"missing PyInstaller spec: {SPEC.relative_to(ROOT)}")

    bundle_path = bundle()
    smoke_test(bundle_path)
    print(f"done: {bundle_path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
