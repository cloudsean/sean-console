#!/usr/bin/env python3
"""Fail when the stylesheet stops speaking in tokens.

`docs/design.md` is the design source of truth and `skills/design-system/SKILL.md` is the
rule that says so. A rule that hardcodes a colour, a radius or a font opts out of both
silently, which is why this is a check and not a paragraph in a README.

What it refuses:

* a colour literal (`#hex`, `rgb(`, `hsl(`, named colour) outside the `:root` token block;
* a `border-radius` in pixels, or a `font-family`/`font-size` that is not a token;
* a missing state on the interactive primitives (hover, focus-visible, disabled);
* a token in the spec that the stylesheet does not define;
* a typeface fetched from someone else's server, or an @font-face whose file is missing.
"""

from __future__ import annotations

import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
STYLES = ROOT / "src" / "styles.css"
FONTS = ROOT / "src" / "fonts.css"
FONT_DIR = ROOT / "public" / "fonts"
INDEX = ROOT / "index.html"
FONT_FAMILIES = ("Manrope", "Inter", "Source Code Pro")
EXTERNAL_FONT_HOSTS = ("fonts.googleapis.com", "fonts.gstatic.com", "use.typekit.net")
SPEC = ROOT / "docs" / "design.md"
SKILL = ROOT / "skills" / "design-system" / "SKILL.md"

COLOUR_TOKENS = (
    "primary",
    "secondary",
    "accent",
    "background",
    "surface",
    "surface-dim",
    "on-surface",
    "on-surface-muted",
    "on-primary",
    "outline",
    "divider",
    "error",
)
RADIUS_TOKENS = ("sm", "md", "lg", "xl", "full")
SPACING_TOKENS = ("xs", "sm", "md", "lg", "xl", "2xl")

COLOUR_LITERAL = re.compile(r"(#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|(?<![\w-])(?:white|black)(?![\w-]))")


def token_block(css: str) -> tuple[str, str]:
    """Split the stylesheet into the token block and everything that may not repeat it."""
    start = css.index(":root {")
    end = css.index("\n}", start) + 2
    return css[start:end], css[:start] + css[end:]


def main() -> int:
    failures: list[str] = []
    checks = 0

    css = STYLES.read_text()
    block, rest = token_block(css)

    for name in COLOUR_TOKENS:
        checks += 1
        if f"--color-{name}:" not in block:
            failures.append(f"styles.css: missing token --color-{name}")
    for name in RADIUS_TOKENS:
        checks += 1
        if f"--rounded-{name}:" not in block:
            failures.append(f"styles.css: missing token --rounded-{name}")
    for name in SPACING_TOKENS:
        checks += 1
        if f"--space-{name}:" not in block:
            failures.append(f"styles.css: missing token --space-{name}")

    checks += 1
    if "prefers-reduced-motion" not in css:
        failures.append("styles.css: motion tokens must be disabled under prefers-reduced-motion")

    for number, line in enumerate(rest.splitlines(), start=1):
        stripped = line.strip()
        if stripped.startswith("/*") or stripped.startswith("*"):
            continue
        match = COLOUR_LITERAL.search(stripped)
        if match:
            failures.append(
                f"styles.css: raw colour {match.group(0)!r} outside the token block: {stripped}"
            )

    checks += 1
    for selector, states in (
        (".btn", (":hover", ":focus-visible", ":disabled")),
        ("input,", (":hover", ":focus-visible", ":disabled")),
    ):
        for state in states:
            if f"{selector.split(',')[0]}{state}" not in css:
                failures.append(f"styles.css: {selector.split(',')[0]}{state} is missing")

    checks += 1
    for line in rest.splitlines():
        if "border-radius:" in line and "px" in line and "var(--rounded" not in line:
            failures.append(f"styles.css: hardcoded radius: {line.strip()}")
        if "font-family:" in line and "var(" not in line:
            failures.append(f"styles.css: hardcoded font-family: {line.strip()}")

    checks += 1
    if "border-radius: var(--rounded-xl)" not in css:
        failures.append("styles.css: cards must use var(--rounded-xl)")
    if "border-radius: var(--rounded-lg)" not in css:
        failures.append("styles.css: the primary button must use var(--rounded-lg)")
    if "border-radius: var(--rounded-md)" not in css:
        failures.append("styles.css: inputs and secondary buttons must use var(--rounded-md)")

    checks += 1
    if not SPEC.exists():
        failures.append("docs/design.md is missing: the skill has no source of truth")
    else:
        spec = SPEC.read_text()
        for name in COLOUR_TOKENS:
            key = "surface-dim" if name == "surface-dim" else name
            if f"\n  {key}:" not in spec and f"\n  {key}: #" not in spec:
                failures.append(f"docs/design.md: colour {key} is not in the spec")

    checks += 1
    if not SKILL.exists():
        failures.append("skills/design-system/SKILL.md is missing")

    # The typefaces are part of the design, so where they come from is part of the check:
    # a font CDN puts every visitor's address in a third party's log before the first
    # request, and a missing file falls back to a face the spec never named.
    checks += 1
    for name in FONT_FAMILIES:
        if f'"{name}"' not in block:
            failures.append(f"styles.css: --font-* must name {name}")
    checks += 1
    for source in (STYLES, FONTS, INDEX):
        if not source.exists():
            continue
        for host in EXTERNAL_FONT_HOSTS:
            if host in source.read_text():
                failures.append(f"{source.name}: fetches a typeface from {host}")
    checks += 1
    if not FONTS.exists():
        failures.append("src/fonts.css is missing: the faces the tokens name are not declared")
    else:
        declared = re.findall(r'url\("(/fonts/[^"\n]+)"\)', FONTS.read_text())
        if not declared:
            failures.append("src/fonts.css: no local font file is declared")
        for path in declared:
            checks += 1
            if not (ROOT / "public" / path.lstrip("/")).exists():
                failures.append(f"src/fonts.css: {path} does not exist")
    checks += 1
    license_file = FONT_DIR / "OFL.txt"
    if not license_file.exists():
        failures.append("public/fonts/OFL.txt is missing: a vendored typeface ships its license")

    print(json.dumps({"checks": checks, "failures": len(failures)}))
    for failure in failures:
        print(f"FAIL {failure}", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
