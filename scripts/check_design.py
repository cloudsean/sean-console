#!/usr/bin/env python3
"""Fail when the console stops being a Cloudscape console.

`docs/design.md` names Cloudscape as the design system and `skills/design-system/SKILL.md`
is the rule that says so. A page that reaches for another component library, an icon set
or a one-off stylesheet opts out of both silently, which is why this is a check and not a
paragraph in a README.

What it refuses:

* a page or component that does not render Cloudscape components;
* an import of the libraries Cloudscape replaced (icons, charts, animation, a bundled
  editor theme);
* the global stylesheet missing from `main.tsx`, or a light page rendered under a dark
  colour scheme;
* a colour literal, a pixel radius or a font stack outside the token block in
  `styles.css`, and any attempt to restyle Cloudscape's own `.awsui-*` internals;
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
MAIN = ROOT / "src" / "main.tsx"
SPEC = ROOT / "docs" / "design.md"
SKILL = ROOT / "skills" / "design-system" / "SKILL.md"
UI_DIRS = (ROOT / "src" / "pages", ROOT / "src" / "components")

FONT_FAMILIES = ("Inter", "Source Code Pro")
FONT_TOKENS = ("--font-heading", "--font-body", "--font-mono")
SPACE_TOKENS = ("xs", "sm", "md", "lg", "xl", "2xl")
CLOUDSCAPE_SPECIFIER = "@cloudscape-design/components"
GLOBAL_STYLES_SPECIFIER = "@cloudscape-design/global-styles"

# The editor is the one surface Cloudscape has no component for: CodeMirror is mounted
# directly, so it is allowed to render without a Cloudscape component of its own.
NO_CLOUDSCAPE_COMPONENT = {"CellEditor.tsx"}

FORBIDDEN_IMPORTS = (
    "lucide-react",
    "recharts",
    "motion/react",
    "@codemirror/theme-one-dark",
)

EXTERNAL_FONT_HOSTS = ("fonts.googleapis.com", "fonts.gstatic.com", "use.typekit.net")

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

    for name in FONT_TOKENS:
        checks += 1
        if f"{name}:" not in block:
            failures.append(f"styles.css: missing token {name}")
    for name in SPACE_TOKENS:
        checks += 1
        if f"--space-{name}:" not in block:
            failures.append(f"styles.css: missing token --space-{name}")

    checks += 1
    if "prefers-reduced-motion" not in css:
        failures.append("styles.css: motion tokens must be disabled under prefers-reduced-motion")

    for line in rest.splitlines():
        stripped = line.strip()
        if stripped.startswith("/*") or stripped.startswith("*"):
            continue
        match = COLOUR_LITERAL.search(stripped)
        if match:
            failures.append(f"styles.css: raw colour {match.group(0)!r} outside the token block: {stripped}")
        if "border-radius:" in line and "px" in line and "var(--" not in line:
            failures.append(f"styles.css: hardcoded radius: {stripped}")
        if "font-family:" in line and "var(" not in line:
            failures.append(f"styles.css: hardcoded font-family: {stripped}")

    # A design system is consumed, not repainted: an app rule that targets a Cloudscape
    # class breaks on the next visual refresh and nobody can tell which rule won.
    checks += 1
    for line in css.splitlines():
        if re.search(r"\.awsui-[\w-]+", line) and "{" in line:
            failures.append(f"styles.css: restyles Cloudscape internals: {line.strip()}")

    checks += 1
    if GLOBAL_STYLES_SPECIFIER not in MAIN.read_text():
        failures.append("main.tsx: does not import @cloudscape-design/global-styles")

    index = INDEX.read_text()
    checks += 1
    if "<title>Sean Console</title>" not in index:
        failures.append("index.html: lost the console title")
    checks += 1
    if 'id="root"' not in index:
        failures.append("index.html: lost the mount point main.tsx renders into")
    checks += 1
    if 'content="light"' not in index:
        failures.append("index.html: the console renders Cloudscape's light theme, so colour-scheme must be light")

    sources = sorted(
        path for directory in UI_DIRS for path in directory.glob("*.tsx")
    )
    checks += 1
    if not sources:
        failures.append("src/pages and src/components hold no UI")
    for path in sources:
        text = path.read_text()
        rel = path.relative_to(ROOT)
        checks += 1
        if path.name not in NO_CLOUDSCAPE_COMPONENT and CLOUDSCAPE_SPECIFIER not in text:
            failures.append(f"{rel}: renders no Cloudscape component")
        for specifier in FORBIDDEN_IMPORTS:
            if f'"{specifier}"' in text:
                failures.append(f"{rel}: imports {specifier}, which Cloudscape replaced")

    checks += 1
    if not SPEC.exists():
        failures.append("docs/design.md is missing: the skill has no source of truth")
    else:
        spec = SPEC.read_text()
        if "Cloudscape" not in spec:
            failures.append("docs/design.md: does not name Cloudscape as the design system")

    checks += 1
    if not SKILL.exists():
        failures.append("skills/design-system/SKILL.md is missing")

    # The typefaces are part of the design, so where they come from is part of the check:
    # a font CDN puts every visitor's address in a third party's log before the first
    # request, and a missing file falls back to a face the spec never named.
    checks += 1
    for name in FONT_FAMILIES:
        if f'"{name}"' not in block:
            failures.append(f"styles.css: a --font-* token must name {name}")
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
    if not (FONT_DIR / "OFL.txt").exists():
        failures.append("public/fonts/OFL.txt is missing: a vendored typeface ships its license")

    print(json.dumps({"checks": checks, "failures": len(failures)}))
    for failure in failures:
        print(f"FAIL {failure}", file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
