#!/usr/bin/env python3
"""Static site, CSP hash parity, and security-header verification for pywind.titanhold.ca."""

from __future__ import annotations

import base64
import hashlib
from html.parser import HTMLParser
from pathlib import Path
import re
import shlex
import sys

ROOT = Path(__file__).resolve().parent.parent

REQUIRED_FILES = [
    "index.html",
    "_headers",
    "robots.txt",
    "LICENSE",
]

FORBIDDEN_PATHS = [
    "_worker.js",
    "wrangler.toml",
    "wrangler.jsonc",
    "wrangler.json",
    "functions",
]

PAOLUCCI_NEAR_ENG_RE = re.compile(
    r"(?:paolucci.{0,180}\bengineers?\b|\bengineers?\b.{0,180}paolucci)",
    re.IGNORECASE | re.DOTALL,
)
TITLE_ENG_RE = re.compile(
    r"\b(?:software|systems|security|hardware|firmware|lead|principal|staff|chief)\s+engineers?\b",
    re.IGNORECASE,
)


class _EventHandlerAuditor(HTMLParser):
    def __init__(self, html_name: str, errors: list[str]) -> None:
        super().__init__(convert_charrefs=True)
        self._html_name = html_name
        self._errors = errors

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        lineno = self.getpos()[0]
        for attr_name, _ in attrs:
            lower = attr_name.lower()
            if lower.startswith("on") and len(lower) > 2:
                self._errors.append(
                    f"{self._html_name}:{lineno}: inline event handler '{lower}' on <{tag.lower()}> violates script-src-attr 'none'"
                )

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)


def _extract_deploy_cp_targets(deploy_txt: str) -> set[str]:
    staged: set[str] = set()
    logical_lines: list[str] = []
    buf = ""
    for raw_line in deploy_txt.splitlines():
        stripped = raw_line.strip()
        if stripped.startswith("#"):
            continue
        if stripped.endswith("\\"):
            buf += stripped[:-1] + " "
        else:
            buf += stripped
            if buf.strip():
                logical_lines.append(buf.strip())
            buf = ""
    if buf.strip():
        logical_lines.append(buf.strip())

    for line in logical_lines:
        if not re.match(r"^cp\s+", line):
            continue
        try:
            tokens = shlex.split(line, comments=True)
        except ValueError:
            continue
        if not tokens or tokens[0] != "cp":
            continue
        args = [t for t in tokens[1:] if not t.startswith("-")]
        if len(args) < 2:
            continue
        for src in args[:-1]:
            staged.add(src.rstrip("/"))
    return staged


def verify_site(root: Path = ROOT) -> list[str]:
    errors: list[str] = []

    for rel in REQUIRED_FILES:
        if not (root / rel).is_file():
            errors.append(f"Missing required static file: {rel}")

    for rel in FORBIDDEN_PATHS:
        if (root / rel).exists():
            errors.append(f"Forbidden Workers/Functions path present: {rel}")

    index_path = root / "index.html"
    headers_path = root / "_headers"
    if index_path.is_file() and headers_path.is_file():
        raw_html = index_path.read_bytes()
        if raw_html.startswith(b"\xef\xbb\xbf"):
            errors.append("index.html: UTF-8 BOM is prohibited")
        if b"\r\n" in raw_html:
            errors.append("index.html: CRLF line endings break deterministic CSP script hashes (use LF)")

        html_txt = raw_html.decode("utf-8")
        headers_txt = headers_path.read_text(encoding="utf-8")

        auditor = _EventHandlerAuditor("index.html", errors)
        auditor.feed(html_txt)
        auditor.close()

        script_hashes = [
            "sha256-" + base64.b64encode(hashlib.sha256(m.group(1)).digest()).decode("ascii")
            for m in re.finditer(rb"<script[^>]*>(.*?)</script>", raw_html, re.S)
        ]
        if not script_hashes:
            errors.append("index.html: expected inline <script> blocks")
        for h in script_hashes:
            token = f"'{h}'"
            if token not in headers_txt:
                errors.append(
                    f"_headers: CSP script-src missing SHA-256 hash {token} for inline <script> in index.html"
                )

        if "<!--email_off--><code>tailwind-merge@3.7.3</code><!--/email_off-->" not in html_txt:
            errors.append(
                "index.html: tailwind-merge@3.7.3 must be wrapped in <!--email_off-->...<!--/email_off--> for Cloudflare Email Obfuscation"
            )

        if re.search(
            r"https?://fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net|unpkg\.com",
            html_txt,
            re.IGNORECASE,
        ):
            errors.append("index.html: external CDN/font reference forbidden")

        for token in (
            "Content-Security-Policy:",
            "default-src 'none'",
            "frame-ancestors 'none'",
            "script-src-attr 'none'",
            "Strict-Transport-Security:",
            "X-Content-Type-Options: nosniff",
            "X-Frame-Options: DENY",
            "https://:project.pages.dev/*",
            "X-Robots-Tag: noindex, nofollow",
        ):
            if token not in headers_txt:
                errors.append(f"_headers missing required directive: {token}")

    deploy_path = root / ".github/workflows/deploy.yml"
    if not deploy_path.is_file():
        errors.append("Missing .github/workflows/deploy.yml")
    else:
        staged = _extract_deploy_cp_targets(deploy_path.read_text(encoding="utf-8"))
        for rel in ("index.html", "_headers", "robots.txt"):
            if rel not in staged:
                errors.append(f"deploy.yml: required static file missing from staging allowlist: {rel}")

    text_exts = {".html", ".md", ".txt", ".yml", ".yaml", ".json"}
    for path in sorted(root.rglob("*")):
        if not path.is_file() or ".git" in path.parts:
            continue
        if path.suffix.lower() not in text_exts and path.name != "_headers":
            continue
        rel = path.relative_to(root).as_posix()
        raw = path.read_bytes()
        if raw.startswith(b"\xef\xbb\xbf"):
            errors.append(f"{rel}: UTF-8 BOM is prohibited")
        plain = re.sub(r"<[^>]+>", " ", raw.decode("utf-8"))
        if PAOLUCCI_NEAR_ENG_RE.search(plain):
            errors.append(f"{rel}: protected title violation ('engineer' near Paolucci)")
        if TITLE_ENG_RE.search(plain):
            errors.append(f"{rel}: prohibited compound title containing 'engineer'")

    return errors


def main() -> int:
    errors = verify_site(ROOT)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1
    print("OK: pywind.titanhold.ca static site verification passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
