# The Arcade — Agent Instructions

## Repository Identity & Architecture

`arcade` is a static browser game suite hosted on GitHub Pages at `/arcade/`.
It houses retro-neon browser arcade games sharing Orbitron + Inter typography, a shared design system (`styles.css`), and an illustrated SVG game card grid (`index.html` + `landing.css`).

---

## Core Rules

1. **Static-Only**
   - Pure client-side HTML, CSS, and JavaScript. No backend servers, databases, or server-side secrets.
2. **No Package Managers or Build Tooling**
   - Do **not** add `package.json`, `node_modules/`, bundlers, or compilation steps.
   - Import any external libraries via CDN (`<script>` / `<link>`). Zero-config local preview servers (`npx -y serve` or `python3 -m http.server`) are fine as long as no dependency files are committed.
3. **Subpath Safety — Relative Paths for All Intra-Repo Assets**
   - Served under `/arcade/`. Never use domain-root absolute paths (`/styles.css`, `/game.js`) for repo assets.
   - Use relative paths for all local assets (`./style.css`, `../styles.css`, `../`).
   - **Sole cross-repo exception:** Root `index.html` links back to the parent site hub using `href="/"`.
4. **Game Isolation**
   - Every game lives in its own top-level folder (`<game-name>/`) and must be self-contained.
   - Games may link to the shared suite stylesheet (`<link rel="stylesheet" href="../styles.css">`) and back to the Arcade root (`<a href="../">`), but must **never** import assets from sibling games.
5. **Origin-Shared `localStorage` Namespacing**
   - Because all GitHub Pages repos under the organization share one browser origin, always namespace persistence keys as `arcade.<game-name>.<key>` (e.g., `arcade.neon-snake.high-score`).
   - Always wrap `localStorage` calls in `try...catch` blocks.
6. **Cache-Busting Static Assets (`?v=N`)**
   - Whenever modifying an existing `.css` or `.js` file (including `landing.css` or `styles.css`), add or increment `?v=<N>` on the referencing `<link>` / `<script>` tags so returning visitors do not mix fresh HTML with stale cached assets.
7. **Font Loading Performance**
   - Load Google Fonts (`Orbitron`, `Inter`) via HTML `<link>` with `preconnect` hints. **Never use CSS `@import`** (prevents FOUT).
8. **Mobile Viewport (`user-scalable=no`)**
   - Permitted strictly on interactive game pages (`<game-name>/index.html`) to prevent accidental double-tap zoom during fast touch play. Never apply to landing pages.

---

## Project Structure

```
arcade/
├── index.html                  # Arcade landing page & SVG game card grid
├── styles.css                  # Shared arcade design system
├── landing.css                 # Landing page styles & card hover themes
├── 404.html                    # Subpath-safe 404 page
├── docs/
│   └── arcade-quality-roadmap.md
├── scripts/
│   ├── check.py                # Architecture & link validator
│   ├── new-game.sh             # Game scaffolding helper
│   └── serve.sh                # Local preview server
├── .templates/arcade-game/     # Starter template
└── <game-name>/                # Self-contained game directory
    ├── index.html
    ├── style.css
    └── game.js                 # Split into modules (audio.js, renderer.js, etc.) as needed
```

---

## Game Page Conventions

Each game (`<game-name>/index.html`) must:
- Import `<link rel="stylesheet" href="../styles.css">` and its own `style.css` (no large inline `<style>` blocks).
- Keep logic in separate `.js` file(s) inside `<game-name>/`.
- Include `<meta charset="UTF-8">`, `<meta name="viewport">`, `<meta name="description">`, and `<title>Game Name — Arcade</title>`.
- Include the standard `.arcade-header` with `<a href="../" class="back-link">← Back to Arcade</a>`.
- Register a card with custom `<svg viewBox="0 0 240 160">` artwork in `index.html` and a `.game-card__thumb--<game-name>` gradient in `landing.css`.

See [`.agents/workflows/add-arcade-game.md`](.agents/workflows/add-arcade-game.md) for the step-by-step checklist.

---

## Quality Standard

- `.templates/arcade-game/` ships with `audio.js`, a compact `.arcade-header` mute button (`M`), guarded JSON `Store`, HiDPI `WORLD` scaling, and a `1/60` fixed-timestep loop.
- [`gravity-wars/`](gravity-wars/) sets the bar for craft—HiDPI rendering, fixed-timestep `1/60` simulation, procedural Web Audio + mute toggle, guarded `localStorage`, and bespoke inline SVG card art.
- **Polish each game's native UX; never clone one game's menu shell onto another genre.** See [`docs/arcade-quality-roadmap.md`](docs/arcade-quality-roadmap.md).
- `scripts/check.py` enforces relative paths, card/folder sync, page metadata, no CSS `@import` Google Fonts, no cross-game leaks, and inline `viewBox="0 0 240 160"` SVG artwork on every `.game-card`.

---

## Validation

Run before committing or opening a PR:

```sh
python3 scripts/check.py
```
