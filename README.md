# pywind-site

Single-file, zero-dependency HTML landing page for **[PyWind](https://github.com/TitanHold/PyWind)** (`pywind-css`, import/CLI `pywind`), a pure-Python rewrite of Tailwind CSS v4 — hosted live at **[pywind.titanhold.ca](https://pywind.titanhold.ca/)**.

## Features

- **100% self-contained** — no external CDNs, fonts, or build step required; open `index.html` directly in any modern browser.
- **Interactive compiler preview & playground** — edit utility classes or toggle chips (`bg-*`, `text-*`, `p-*`, `rounded-*`, `shadow-*`, `hover:scale-105`, arbitrary values like `p-[26px]`), switch between live preview and compiled CSS output, and toggle dark preview, mobile width, and minification.
- **Framework integration examples** — FastAPI + Jinja2, Django, Flask, FastHTML, and CLI/CI.
- **Accessible & responsive** — light/dark theme toggle, responsive popover navigation, scrollspy indicator, keyboard-navigable tabs, responsive comparison table, CLI reference, FAQ accordions, Release Spec dialog, and reduced-motion support.

> **Note:** The companion compiler lives at **[TitanHold/PyWind](https://github.com/TitanHold/PyWind)** ([docs wiki](https://github.com/TitanHold/PyWind/wiki)) and is published on PyPI as **[`pywind-css` `0.1.0`](https://pypi.org/project/pywind-css/0.1.0/)** (`pip install pywind-css` — do **not** run `pip install pywind`, which is an unrelated 2017 package). Source clones require Git ≥ 2.41 for SHA-256.
>
> The in-browser playground on this page simulates a subset of utility rules client-side in JavaScript (the Python compiler differs on details like `--color-black`, `focus:` vs `focus-visible:`, and `space-y-*`). Benchmark timings and wheel sizes shown on the page match measured `TitanHold/PyWind` results from `benchmarks/bench_incremental.py`.

## Preview & Verification

Verify CSP hash parity and headers, then open `index.html` directly or serve locally:

```bash
python3 scripts/verify-site.py
python3 -m http.server 8000
```

## GitHub Actions Deployment

[`deploy.yml`](.github/workflows/deploy.yml) deploys the allowlisted static bundle (`index.html`, `_headers`, `robots.txt`) to Cloudflare Pages project `pywind-site` (**[pywind.titanhold.ca](https://pywind.titanhold.ca/)**) inside the `production` GitHub Environment.

Required `production` environment secrets:
- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` — Cloudflare Account API Token scoped strictly to `Account -> Cloudflare Pages -> Edit`.

## Pure-Static Web & Python Verifier Best Practices

- **100% Pure-Static Cloudflare Pages (Zero Compute):** This site MUST stay pure static with zero `_worker.js`, zero `wrangler.*` (`wrangler.toml`, `wrangler.jsonc`, `wrangler.json`), and zero Pages Functions (`functions/`). `scripts/verify-site.py` fails immediately if any forbidden Workers/Functions path exists.
- **Explicit Deploy Allowlist Staging:** `.github/workflows/deploy.yml` stages only explicit static allowlist files (`index.html`, `_headers`, `robots.txt` via `cp`, never denylist or full-tree uploads), enforced automatically by `scripts/verify-site.py`.
- **CSP Hardening & Externalization Roadmap:** `_headers` enforces `default-src 'none'`, `frame-ancestors 'none'`, `script-src-attr 'none'`, `object-src 'none'`, `COOP: same-origin`, `COEP: require-corp`, `CORP: same-origin`, HSTS preload, and `X-Robots-Tag: noindex, nofollow` on `*.pages.dev`, with zero external CDNs/fonts and zero inline `on*=` event handlers. Currently `index.html` relies on LF-dependent SHA-256 inline `<script>` hashes and `style-src 'self' 'unsafe-inline'`; the target hardening step is to externalize inline `<style>` and `<script>` blocks into `assets/css/` and `assets/js/` so `_headers` drops `'unsafe-inline'` and inline script hashes (reaching strict `style-src 'self'`, `style-src-attr 'none'`, and `script-src 'self'`).
- **HTML, CSS & Python Verification Standards:** Run `py scripts/verify-site.py` (or `python3 scripts/verify-site.py`) before every commit and keep all text files BOM-free UTF-8 with Unix LF (`\n`). Target CI quality gates add The Nu Html Checker (`vnu`) or `HTMLHint` for HTML5/ARIA validation, **Stylelint** (`stylelint-config-standard`) once CSS is externalized, **`ruff`** (`ruff check` + `ruff format --check`) for `scripts/verify-site.py`, and **`zizmor`** static workflow auditing across `.github/workflows/*.yml` (with full-SHA pinned actions and `codeql.yml` parity).

## License

MIT — see [LICENSE](LICENSE).
