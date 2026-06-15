#!/usr/bin/env python3
"""Add a single bird to the illustration set.

Runs the full new-bird pipeline end to end:

    1. pregen.py     --species "Sci|Com"            (render both poses)
    2. cutout.py     <slug> <slug>-2 --force --method colorkey
    3. build_masks.py
    4. apt.js        bump SKETCH_VERSION + IMG_VERSION (rN -> rN+1) and
                     replace the trailing "// ... updated." comment with
                     the new species.

GEMINI_API_KEY must already be set in the environment - the key is never
read from disk or written anywhere. Run it like the manual sequence:

    export GEMINI_API_KEY=...
    cd ~/BirdNET-Pi/avian/scripts
    python3 add_bird.py "Melanerpes carolinus|Red-bellied Woodpecker"
"""
from __future__ import annotations
import argparse
import os
import re
import subprocess
import sys
from pathlib import Path


SCRIPTS_DIR = Path(__file__).resolve().parent
APT_JS = SCRIPTS_DIR.parent / "frontend" / "apt.js"


def slugify(sci: str) -> str:
    """Match avian/scripts/pregen.py slugify() exactly."""
    return re.sub(r"[^a-z0-9]+", "-", sci.lower()).strip("-")


def parse_species(arg: str) -> tuple[str, str]:
    for sep in ("|", "_", ","):
        if sep in arg:
            sci, com = arg.split(sep, 1)
            sci, com = sci.strip(), com.strip()
            if sci and com:
                return sci, com
    sys.exit(f"error: species must be 'Sci|Com' (got: {arg!r})")


def run(cmd: list[str], *, cwd: Path = SCRIPTS_DIR) -> None:
    print(f"\n$ {' '.join(cmd)}", flush=True)
    subprocess.run(cmd, cwd=cwd, check=True)


def bump_apt_js(sci: str, com: str) -> tuple[str, str]:
    """Bump rN -> rN+1 on both SKETCH_VERSION and IMG_VERSION and update
    the trailing 'updated' comment. Returns (old_tag, new_tag)."""
    text = APT_JS.read_text(encoding="utf-8")

    # Pull the current SKETCH_VERSION tag; both vars are kept in lockstep.
    m = re.search(r"var\s+SKETCH_VERSION\s*=\s*'([^']+)'", text)
    if not m:
        sys.exit(f"error: could not find SKETCH_VERSION in {APT_JS}")
    old = m.group(1)

    num = re.match(r"^r(\d+)$", old)
    if not num:
        sys.exit(f"error: SKETCH_VERSION {old!r} is not 'rN'; bump it manually")
    new = f"r{int(num.group(1)) + 1}"

    note = f"{com} ({sci}) cutouts updated."

    def replace_var(match: re.Match) -> str:
        return f"{match.group('head')}'{new}'; // {note}"

    # Replace the `var X = '...'; // ...` line and drop any follow-on
    # comment lines (the manual workflow tends to leave a second line of
    # comment behind that no longer matches the new bird).
    pattern = re.compile(
        r"(?P<head>var\s+(?:SKETCH_VERSION|IMG_VERSION)\s*=\s*)"
        r"'[^']*'\s*;\s*//[^\n]*"
        r"(?:\n[ \t]*//[^\n]*)*"
    )
    new_text, n = pattern.subn(replace_var, text)
    if n != 2:
        sys.exit(f"error: expected to rewrite 2 version lines in apt.js, got {n}")

    APT_JS.write_text(new_text, encoding="utf-8")
    return old, new


def main() -> int:
    ap = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument(
        "species",
        help="'Sci|Com', e.g. \"Melanerpes carolinus|Red-bellied Woodpecker\"",
    )
    args = ap.parse_args()

    if not os.environ.get("GEMINI_API_KEY"):
        sys.exit("error: GEMINI_API_KEY is not set in the environment")

    for needed in ("pregen.py", "cutout.py", "build_masks.py"):
        if not (SCRIPTS_DIR / needed).is_file():
            sys.exit(f"error: missing {needed} next to add_bird.py")
    if not APT_JS.is_file():
        sys.exit(f"error: cannot find {APT_JS}")

    sci, com = parse_species(args.species)
    slug = slugify(sci)
    py = sys.executable or "python3"

    print(f"==> {com} ({sci})  slug={slug}", flush=True)

    run([py, "pregen.py", "--species", f"{sci}|{com}"])
    run([py, "cutout.py", slug, f"{slug}-2", "--force", "--method", "colorkey"])
    run([py, "build_masks.py"])

    old, new = bump_apt_js(sci, com)
    print(f"\n==> apt.js: SKETCH_VERSION + IMG_VERSION bumped {old} -> {new}")
    print(f"==> done: {com}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as e:
        sys.exit(f"error: '{' '.join(e.cmd)}' exited {e.returncode}")
    except KeyboardInterrupt:
        sys.exit(130)
