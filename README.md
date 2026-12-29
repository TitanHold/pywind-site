# pywind-site

Single-file, zero-dependency HTML landing page for **PyWind**, a concept pure-Python rewrite of Tailwind CSS.

## Features

- **100% self-contained** — no external CDNs, fonts, or build step required; open `index.html` directly in any modern browser.
- **Interactive compiler preview & playground** — edit utility classes or toggle chips (`bg-*`, `text-*`, `p-*`, `rounded-*`, `shadow-*`, `hover:scale-105`, arbitrary values like `p-[26px]`), switch between live preview and compiled CSS output, and toggle dark preview, mobile width, and minification.
- **Framework integration examples** — FastAPI + Jinja2, Django, Flask, FastHTML, and CLI/CI.
- **Accessible & responsive** — light/dark theme toggle, responsive popover navigation, scrollspy indicator, keyboard-navigable tabs, responsive comparison table, CLI reference, FAQ accordions, and reduced-motion support.

> **Note:** PyWind is presented here as a concept showcase. The in-browser compiler simulates a subset of utility rules client-side in JavaScript, and benchmark charts show representative illustrative values.

## Preview locally

Open `index.html` directly, or serve it with Python:

```bash
python3 -m http.server 8000
```

## License

MIT — see [LICENSE](LICENSE).
