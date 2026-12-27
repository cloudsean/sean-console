#!/usr/bin/env python3
"""Repository checks: hygiene, credential scan and documentation links.

Runs in CI on every pull request. No third-party dependencies, so the check
never blocks on a package install.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "dist", "build", ".mypy_cache"}

SECRET_PATTERNS = {
    "private key": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "aws access key": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "github token": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}"),
    "huggingface token": re.compile(r"\bhf_[A-Za-z0-9]{30,}"),
    "api key": re.compile(r"\bsk-[A-Za-z0-9]{24,}"),
    "modal token": re.compile(r"\bak-[A-Za-z0-9]{20,}\b"),
}

LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
EXTERNAL = ("http://", "https://", "mailto:", "#")
TEXT_SUFFIXES = {
    ".md", ".py", ".go", ".ts", ".tsx", ".js", ".json", ".yaml", ".yml", ".sql",
    ".proto", ".tf", ".toml", ".txt", ".sh", ".cfg", ".ini",
}

REQUIRED = (
    "README.md",
    "AGENTS.md",
    "SECURITY.md",
    "CONTRIBUTING.md",
    "CHANGELOG.md",
    ".gitignore",
    ".github/CODEOWNERS",
    ".github/pull_request_template.md",
    "docs/ARCHITECTURE.md",
    "docs/TEST_PLAN.md",
)

failures: list[str] = []
checks = 0
scanned = 0


def walk():
    for path in ROOT.rglob("*"):
        if not path.is_file() or SKIP_DIRS.intersection(path.parts):
            continue
        yield path


def main() -> int:
    global checks, scanned

    for missing in REQUIRED:
        checks += 1
        if not (ROOT / missing).is_file():
            failures.append("missing required file %s" % missing)

    for path in walk():
        scanned += 1
        rel = path.relative_to(ROOT)
        raw = path.read_bytes()
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            # A binary file has no line endings to police. This check reads every file,
            # and a vendored font is a file: matching bytes in a glyph table is not a
            # style problem.
            continue
        if b"\r\n" in raw:
            checks += 1
            failures.append("%s: CRLF line endings" % rel)
        if path.suffix in TEXT_SUFFIXES or path.name in {".gitignore", ".gitkeep", "Makefile"}:
            for number, line in enumerate(text.splitlines(), 1):
                if line != line.rstrip():
                    checks += 1
                    failures.append("%s:%d: trailing whitespace" % (rel, number))
        for label, pattern in SECRET_PATTERNS.items():
            if pattern.search(text):
                checks += 1
                failures.append("%s: possible %s" % (rel, label))
        if path.suffix == ".md":
            for target in LINK.findall(text):
                if target.startswith(EXTERNAL):
                    continue
                link = target.split("#", 1)[0]
                if not link:
                    continue
                checks += 1
                if not (path.parent / link).resolve().exists():
                    failures.append("%s: broken link %s" % (rel, target))

    for failure in failures:
        print("FAIL " + failure)
    if not scanned:
        failures.append("no files scanned")

    # The design system is a build gate, not advice: a rule that hardcodes a colour
    # opts out of docs/design.md silently, so it fails here rather than in review.
    design = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "check_design.py")],
        capture_output=True,
        text=True,
    )
    checks += 1
    if design.returncode != 0:
        failures.extend(line[len("FAIL ") :] for line in design.stderr.splitlines() if line.startswith("FAIL "))

    print(json.dumps({"files": scanned, "checks": checks, "failures": len(failures)}))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
