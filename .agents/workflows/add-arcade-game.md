---
description: How to add a new game to The Arcade
---

# Add a New Arcade Game

## 2-Session Build Playbook

Follow this playbook so every new game ships at the same craft bar as the existing 15 games—without homogenizing game UIs.

### Session 1 — Core Loop, Determinism & Native UX

1. **Scaffold the game** — Run `./scripts/new-game.sh <game-name>` (or copy `.templates/arcade-game/` to `<game-name>/` using a kebab-case directory name). This pre-wires `audio.js`, `.arcade-header` mute (`M`), guarded JSON `Store`, HiDPI `WORLD` scaling, and a `1/60` fixed-timestep loop.
2. **Design genre-native UX (no cloned shells)**:
   - Update `<title>` (`<Game Name> — Arcade`), `<meta name="description">`, header title, and emoji favicon in `index.html`.
   - Match the UX to the genre: instant translucent canvas overlay for coin-op action, board-first layout with inline opponent controls for tabletop, or bespoke console/dashboard panels for puzzle/strategy/idle. Do **not** clone a `.mode-bar` or multi-card menu screen, and do **not** bolt on filler modes.
3. **Implement deterministic core gameplay**:
   - Keep velocities, timers, and physics on the fixed `FRAME_DT = 1 / 60` accumulator loop (or GPU-composited transitions for DOM/SVG games) so 60Hz, 120Hz, and 240Hz monitors play identically.
   - Render canvas games in logical `WORLD` coordinates on a HiDPI (`devicePixelRatio`) canvas.
   - Deliver on every mechanic promised in `<meta name="description">` and the landing card copy.
4. **Input parity & guarded persistence**:
   - Support both desktop (keyboard/mouse) and mobile/touch controls natural to the genre (e.g., `pointerdown`, drag, swipe, or compact touch buttons).
   - Store all progress, high scores, and settings through the guarded JSON `Store` helper under `arcade.<game-name>.*` (`try...catch`).

### Session 2 — Procedural Audio, Polish, SVG Card Art & Verification

1. **Bespoke procedural Web Audio (`audio.js`)**:
   - Replace the minimal placeholder cues in `audio.js` with zero-dependency Web Audio synthesis tailored to the game's theme (e.g., tactile clacks, harmonic rising combo scales, depth-filtered synth pulses, or geological crunch).
   - Keep the gesture-safe `AudioContext` unlock, master gain, noise-buffer helper, `.arcade-header` mute button (`M` shortcut), and guarded `arcade.<game-name>.muted` persistence.
2. **Kinetic visual feedback & polish**:
   - Layer readable visual affordances and juice—hitstop, sparks, telegraph lines, hover/anticipation previews, subtle screen shake, and responsive mobile layout (`style.css`).
3. **Register landing card & custom SVG art**:
   - Add a `.game-card` to `<section class="games-grid">` in `index.html` with bespoke inline `<svg viewBox="0 0 240 160">` artwork capturing the game's signature look.
   - Add `.game-card__thumb--<game-name>` gradient styling to `landing.css` (and bump `landing.css?v=N` in `index.html`).
4. **Cache-bust & verify**:
   - Add or increment `?v=N` query strings on every modified local `.css` and `.js` `<link>`/`<script>` tag.
   - Preview locally with `./scripts/serve.sh`, run `node --check` on all `.js` files in `<game-name>/`, and run `python scripts/check.py` (or `python3 scripts/check.py`).

## Definition of Done

- [ ] **Genre-native UX:** Fits the game's genre cleanly; no cloned `.mode-bar`, cookie-cutter multi-card menus, or filler modes.
- [ ] **Bespoke procedural Web Audio:** Zero-dependency `audio.js` tailored to the theme, with gesture-safe unlock, master gain, compact `.arcade-header` mute toggle (`M` shortcut), and guarded `arcade.<game-name>.muted`.
- [ ] **HiDPI & 60Hz determinism:** Canvas games render in logical `WORLD` coordinates with `devicePixelRatio` scaling and step gameplay on `FRAME_DT = 1 / 60` (DOM/SVG games use smooth `rAF` / GPU-composited transforms).
- [ ] **Desktop + touch input parity:** Smooth, intuitive controls on both desktop and mobile viewports with zero console errors.
- [ ] **Cache-busting (`?v=N`):** All modified local `<link>` and `<script>` tags (including `landing.css` in `index.html`) carry updated `?v=N` query parameters.
- [ ] **Custom `240×160` SVG card art:** Card registered in `index.html` with inline `<svg viewBox="0 0 240 160">` artwork and matching `.game-card__thumb--<game-name>` gradient in `landing.css`.
- [ ] **Suite invariants & storage:** Relative paths only (`../styles.css`, `../`, `./style.css`, `./audio.js`, `./game.js`), complete metadata (`<title>`, `<meta name="description">`, viewport), Google Fonts via `<link>` + `preconnect` (no CSS `@import`), and `localStorage` keys namespaced under `arcade.<game-name>.*` inside `try...catch`.
- [ ] **Checks pass:** `node --check` passes on all new/modified `.js` files and `python scripts/check.py` exits `0`.
