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

## License

MIT — see [LICENSE](LICENSE).
