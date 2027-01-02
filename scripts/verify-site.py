#!/usr/bin/env python3
"""Strict static site, CSP, JS DOM-sink, metadata, and deploy-parity verification for pywind.titanhold.ca."""

from __future__ import annotations

from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
import re
import shlex
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent

REQUIRED_FILES = [
    "index.html",
    "_headers",
    "robots.txt",
    "sitemap.xml",
    "llms.txt",
    ".well-known/security.txt",
    "assets/css/site.css",
    "assets/js/theme-init.js",
    "assets/js/site.js",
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

FORBIDDEN_JS_PATTERNS = (
    ("innerHTML", re.compile(r"\.innerHTML\b")),
    ("outerHTML", re.compile(r"\.outerHTML\b")),
    ("insertAdjacentHTML", re.compile(r"\.insertAdjacentHTML\b")),
    ("document.write", re.compile(r"\bdocument\.write\b")),
    ("eval()", re.compile(r"\beval\s*\(")),
    ("new Function", re.compile(r"\bnew\s+Function\b")),
    ("inline style mutation (.style.)", re.compile(r"\.style\.")),
)


class _StrictHtmlAuditor(HTMLParser):
    def __init__(self, html_name: str, errors: list[str]) -> None:
        super().__init__(convert_charrefs=True)
        self._html_name = html_name
        self._errors = errors
        self._in_script = False
        self._in_style = False
        self.local_refs: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        lineno = self.getpos()[0]
        tag_l = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}

        for attr_name, _ in attrs:
            lower = attr_name.lower()
            if lower.startswith("on") and len(lower) > 2:
                self._errors.append(
                    f"{self._html_name}:{lineno}: inline event handler '{lower}' on <{tag_l}> violates script-src-attr 'none'"
                )
            elif lower == "style":
                self._errors.append(
                    f"{self._html_name}:{lineno}: inline style= attribute on <{tag_l}> violates style-src-attr 'none'"
                )

        if tag_l == "style":
            self._in_style = True
            self._errors.append(
                f"{self._html_name}:{lineno}: inline <style> element violates strict style-src 'self'"
            )
        elif tag_l == "script":
            self._in_script = True
            src = attr_map.get("src", "").strip()
            if not src:
                self._errors.append(
                    f"{self._html_name}:{lineno}: inline <script> without src= violates strict script-src 'self'"
                )
            elif src.startswith(("http://", "https://", "//", "javascript:", "data:")):
                self._errors.append(
                    f"{self._html_name}:{lineno}: external or active <script src={src!r}> prohibited"
                )
            elif src.startswith("/"):
                self.local_refs.append(src)
        elif tag_l == "link":
            rel = attr_map.get("rel", "").lower()
            href = attr_map.get("href", "").strip()
            if "stylesheet" in rel and href.startswith("/"):
                self.local_refs.append(href)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)

    def handle_data(self, data: str) -> None:
        if self._in_script and data.strip():
            self._errors.append(
                f"{self._html_name}:{self.getpos()[0]}: inline <script> body content prohibited"
            )
        if self._in_style and data.strip():
            self._errors.append(
                f"{self._html_name}:{self.getpos()[0]}: inline <style> body content prohibited"
            )

    def handle_endtag(self, tag: str) -> None:
        tag_l = tag.lower()
        if tag_l == "script":
            self._in_script = False
        elif tag_l == "style":
            self._in_style = False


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
            errors.append("index.html: CRLF line endings prohibited (use LF)")

        html_txt = raw_html.decode("utf-8")
        headers_txt = headers_path.read_text(encoding="utf-8")

        auditor = _StrictHtmlAuditor("index.html", errors)
        auditor.feed(html_txt)
        auditor.close()

        for ref in auditor.local_refs:
            target = root / ref.lstrip("/")
            if not target.is_file():
                errors.append(f"index.html: missing referenced local asset {ref}")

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

        csp_match = re.search(r"^\s*Content-Security-Policy:\s*(.+)$", headers_txt, re.MULTILINE)
        if not csp_match:
            errors.append("_headers missing Content-Security-Policy directive line")
        else:
            csp_val = csp_match.group(1).strip()
            for forbidden in ("'unsafe-inline'", "'unsafe-eval'", "'sha256-"):
                if forbidden in csp_val:
                    errors.append(f"_headers CSP must not contain {forbidden}")

        for token in (
            "Content-Security-Policy:",
            "default-src 'none'",
            "frame-ancestors 'none'",
            "style-src 'self'",
            "style-src-attr 'none'",
            "script-src 'self'",
            "script-src-attr 'none'",
            "object-src 'none'",
            "Strict-Transport-Security:",
            "X-Content-Type-Options: nosniff",
            "X-Frame-Options: DENY",
            "Cross-Origin-Embedder-Policy: require-corp",
            "https://:project.pages.dev/*",
            "X-Robots-Tag: noindex, nofollow",
            "/assets/*",
            "/sitemap.xml",
            "/llms.txt",
            "/.well-known/security.txt",
        ):
            if token not in headers_txt:
                errors.append(f"_headers missing required directive: {token}")

    for js_path in sorted((root / "assets/js").glob("*.js")):
        rel = js_path.relative_to(root).as_posix()
        raw = js_path.read_bytes()
        if raw.startswith(b"\xef\xbb\xbf"):
            errors.append(f"{rel}: UTF-8 BOM is prohibited")
        if b"\r\n" in raw:
            errors.append(f"{rel}: CRLF line endings prohibited (use LF)")
        js_txt = raw.decode("utf-8")
        for label, pat in FORBIDDEN_JS_PATTERNS:
            if pat.search(js_txt):
                errors.append(f"{rel}: prohibited DOM sink / inline-style pattern: {label}")

    for css_path in sorted((root / "assets/css").glob("*.css")):
        rel = css_path.relative_to(root).as_posix()
        css_txt = css_path.read_text(encoding="utf-8")
        if re.search(r"url\(\s*['\"]?\s*(?:https?:|//|javascript:)", css_txt, re.IGNORECASE):
            errors.append(f"{rel}: external or active url() reference violates self-only CSP")
        if re.search(r"@import\s+", css_txt, re.IGNORECASE):
            errors.append(f"{rel}: @import is prohibited")

    sitemap_path = root / "sitemap.xml"
    if sitemap_path.is_file():
        try:
            sm_root = ET.fromstring(sitemap_path.read_text(encoding="utf-8"))
        except ET.ParseError as exc:
            errors.append(f"sitemap.xml: invalid XML: {exc}")
        else:
            locs = [
                (n.text or "").strip()
                for n in sm_root.iter()
                if n.tag.endswith("}loc") or n.tag == "loc"
            ]
            if "https://pywind.titanhold.ca/" not in locs:
                errors.append("sitemap.xml: missing https://pywind.titanhold.ca/ <loc>")

    sec_path = root / ".well-known/security.txt"
    if sec_path.is_file():
        sec_txt = sec_path.read_text(encoding="utf-8")
        if "Canonical: https://pywind.titanhold.ca/.well-known/security.txt" not in sec_txt:
            errors.append(".well-known/security.txt: missing canonical URL")
        exp = re.search(r"^Expires:\s*(.+)$", sec_txt, re.MULTILINE)
        if not exp:
            errors.append(".well-known/security.txt: missing Expires")
        else:
            try:
                parsed_exp = datetime.fromisoformat(exp.group(1).strip().replace("Z", "+00:00"))
            except ValueError:
                errors.append(".well-known/security.txt: invalid Expires timestamp")
            else:
                if parsed_exp <= datetime.now(timezone.utc):
                    errors.append(".well-known/security.txt: Expires timestamp has lapsed")

    deploy_path = root / ".github/workflows/deploy.yml"
    if not deploy_path.is_file():
        errors.append("Missing .github/workflows/deploy.yml")
    else:
        staged = _extract_deploy_cp_targets(deploy_path.read_text(encoding="utf-8"))
        for rel in (
            "index.html",
            "_headers",
            "robots.txt",
            "sitemap.xml",
            "llms.txt",
            "assets",
            ".well-known",
        ):
            if rel not in staged:
                errors.append(f"deploy.yml: required static path missing from staging allowlist: {rel}")

    text_exts = {".html", ".md", ".txt", ".xml", ".yml", ".yaml", ".json", ".css", ".js"}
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
