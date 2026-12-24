---
description: How to add a new game to The Arcade
---

# Add a New Arcade Game

## Steps

1. **Scaffold the game** — Run `./scripts/new-game.sh <game-name>` (or copy `.templates/arcade-game/` to `<game-name>/` with a kebab-case directory name).
2. **Customize game files**:
   - `index.html`: Update `<title>` (`<Game Name> — Arcade`), `<meta name="description">`, header title, and emoji favicon.
   - `style.css`: Adjust colors, canvas aspect ratio, and HUD accents. Keep styles in `style.css`.
   - `game.js`: Implement game logic, controls, rendering, and audio (split into `audio.js`, `renderer.js`, etc. as needed).
   - **LocalStorage:** Namespace keys as `arcade.<game-name>.<key>` inside `try...catch`.
3. **Register card and thumbnail** — Add the game card with custom inline `<svg viewBox="0 0 240 160">` art in `index.html` (`<section class="games-grid">`) and add `.game-card__thumb--<game-name>` to `landing.css` (bump `landing.css?v=N` in `index.html`).
4. **Verify & validate** — Preview with `./scripts/serve.sh` and run `python3 scripts/check.py`.

## Definition of Done

- [ ] `python3 scripts/check.py` passes with zero errors.
- [ ] Card registered in `index.html` with custom SVG art and gradient in `landing.css`.
- [ ] Relative paths verified (`../styles.css`, `../`, `./style.css`, `./game.js`).
- [ ] Metadata complete (`<title>`, `<meta name="description">`, viewport).
- [ ] Google Fonts loaded via `<link>` + `preconnect` (no CSS `@import`).
- [ ] `localStorage` keys namespaced under `arcade.<game-name>.*`.
- [ ] No console errors and usable on both desktop and mobile viewports.
