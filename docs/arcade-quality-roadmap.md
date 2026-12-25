# The Arcade — Tailored Quality & Polish Roadmap

**Status:** Completed — All 15 Launch Games Upgraded  
**Craft Inspiration:** [Gravity Wars](../gravity-wars/index.html) (`gravity-wars/`)

This document lays out concrete, **genre-tailored** upgrade plans to bring every game in `arcade/` up to the level of craft, game feel, audio-visual juice, and engineering polish demonstrated in `gravity-wars/`—**without homogenizing the games or copying the same UI/menu structure across the suite**.

> **CRITICAL DESIGN PRINCIPLE — Polish the Individual Game, Never Clone the Shell:**
> - **NO Cookie-Cutter Menus or `.mode-bar` Cloning:** Do **not** copy Gravity Wars' 3-card startup `<section class="menu">` or persistent `.mode-bar` into other games. That layout fits a turn-based artillery game (`Vs AI` / `2P` / `Challenges`); it hurts coin-op action games, puzzles, deckbuilders, tower defense, and idle games.
> - **NO Bolted-On Filler Modes:** Do **not** invent extra modes ("Blitz", "Sudden Death", "Time Attack") just to fill a mode switcher. One deep, well-tuned, genuinely fun core loop beats four shallow modes. Only offer opponent/setup choices where the genre naturally demands it (e.g., `1P vs AI` vs `2P` in a 2-player board game).
> - **Preserve Each Game's Native UX Flow:**
>   - *Coin-op reflex & endless games* (`bit-breaker`, `gravity-drop`, `parallax-runner`, `starfield-survivor`): Keep translucent in-canvas overlays ("Tap or press Space to start" → instant action → 1-tap retry). Zero separate menu screens between the player and the arena.
>   - *Level-based & puzzle games* (`grid-lock`, `pixel-maze`, `glyph-decoder`): Keep the puzzle/maze front-and-center with existing overlay panels, smooth stage transitions, or compact level drawers.
>   - *Systems, strategy & idle games* (`rogue-signal`, `tower-surge`, `asteroid-miner`): Enhance their bespoke interfaces (probe sector map & card table, tower build bar & inspector, zero-menu clicker dashboard).
>   - *Tabletop board games* (`quantum-checkers`): Keep the board immediately visible on load with compact inline opponent controls (`1P vs AI` / `2P`) rather than hiding the board behind a menu page.
> - **Unobtrusive Audio Toggle:** Place a compact mute button (`🔊` / `🔇`, `M` shortcut) cleanly in `.arcade-header` or the game's existing control bar.

> **Repository Guardrails (Apply to Every Upgrade Session):**
> - Pure static HTML/CSS/JS only (no `npm`/`pnpm`, no `package.json`, no build step).
> - Relative paths only (`./`, `../`); never use domain-root `/...` paths.
> - Load Google Fonts (`Orbitron`, `Inter`) via `<link>` + `preconnect` in HTML, never CSS `@import`.
> - Link suite styles via `../styles.css`; never import assets across sibling games or suites.
> - Namespace all `localStorage` keys as `arcade.<game-name>.<key>` inside `try...catch` blocks.
> - Bump `?v=<N>` query parameters on modified local `<link>` / `<script>` tags (including `landing.css` in `arcade/index.html` when edited) to bust GitHub Pages browser caches.
> - Run `python3 scripts/check.py` (or `python scripts/check.py`) at the end of every session.

---

## 1. What "Gravity Wars Quality" Means (Universal Craft, Bespoke Expression)

What made `gravity-wars/` stand out wasn't its menu layout—it was the depth of care put into physics, feedback, sound, and visual clarity. Those qualities translate **differently** to every genre:

1. **Make the Core Mechanic Genuinely Fun ("Game Feel & Depth")**
   - Deliver on every promise made on the game's landing card and `<meta name="description">`.
   - Add mechanics that deepen *that specific genre*: chain-reaction bricks and magnet serves in a brick-breaker; true gravitational shear & risk-dives in a vertical dodger; tactile sliding detents & exit animations in a block puzzle; synesthetic musical notes in a pattern decoder; active drill heat & rare comets in an idle miner.

2. **Bespoke Procedural Web Audio (`audio.js`)**
   - Zero-dependency Web Audio synthesis (`AudioContext` unlocked safely on first user gesture) tailored to the game's theme—never generic beeps:
     - *Mechanical/tactile clacks* for board & sliding-block puzzles (`quantum-checkers`, `grid-lock`).
     - *Harmonic rising scales & combo synths* for arcade action (`bit-breaker`, `gravity-drop`).
     - *Depth-filtered / spatial audio* for layered movement (`parallax-runner`, `pixel-maze`).
     - *Sci-fi radio telemetry, turret punch, or geological crunch* (`rogue-signal`, `tower-surge`, `asteroid-miner`).
   - Persist mute preference in `arcade.<game-name>.muted` via a clean header toggle.

3. **Crisp Rendering & Kinetic Visual Feedback**
   - **Canvas games:** Render on HiDPI (`devicePixelRatio`) canvases mapped to consistent logical coordinates so visuals are razor-sharp on Retina/4K displays and difficulty never warps with browser window size.
   - **DOM/SVG games:** Use smooth GPU-composited transforms, clear hover/anticipation previews, SVG arcs/tethers, and satisfying completion animations.
   - Layer meaningful feedback—hitstop, directional sparks, near-miss graze flashes, subtle collision micro-shake, and clear hazard telegraphs.

4. **Deterministic Simulation & Bug-Free State**
   - Action games must step velocities and timers using `dt` / fixed-timestep accumulators (`1/60`) rather than raw `requestAnimationFrame` frame counts so 60Hz, 120Hz, and 240Hz monitors play identically.
   - Split scripts into clean modules (`audio.js`, `renderer.js`, etc.) **only as natural for that game's codebase**, extending existing namespaces (`RSGame`, `TS`, `Game`) rather than forcing identical boilerplates.

5. **Natural, Genre-Appropriate Controls**
   - Every game should feel great on both desktop and mobile/touch using inputs suited to its mechanics: direct block dragging (`grid-lock`), corridor-gliding swipes (`pixel-maze`), decoupled WASD vs pointer follow (`starfield-survivor`), unified `pointerdown` multi-tap (`asteroid-miner`), and number-key shortcuts (`glyph-decoder`, `tower-surge`).

6. **Custom Landing Card Artwork (`index.html`)**
   - When finishing a game's final upgrade session, replace flat emoji/CSS placeholder art on `arcade/index.html` with a custom `<svg viewBox="0 0 240 160">` illustration capturing that game's signature look.

---

## 2. Portfolio Status & Triage Matrix

| Priority | Game | Genre & Native UX | Key Bugs & Tailored Upgrade Focus | Status |
| --- | --- | --- | --- | --- |
| **Done** | [`warp-chess`](../warp-chess/index.html) | Portal Chess | Deterministic warp engine, telefrag rules, 3-tier AI, warp puzzles, SVG beams & audio | ✅ Complete |
| **Done** | [`cyber-pong`](../cyber-pong/index.html) | Cyber Paddle Duel | Sub-stepped `1/60` physics, 5 mid-court anomalies, 3-tier AI, mouse/dual-touch, audio | ✅ Complete |
| **Done** | [`neon-snake`](../neon-snake/index.html) | Rhythm Neon Snake | 2-step turn buffer, sub-tick HiDPI interpolation, speed-locked synth beat, combos, SVG card art | ✅ Complete |
| **Done** | [`quantum-checkers`](../quantum-checkers/index.html) | Tabletop Board Strategy (Board-first UI) | Fixed multi-jump lock, Quantum Entanglement pairs + SVG tethers, inline 1P AI (3 tiers) / 2P toggle, `? Rules` popover, tactile `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`grid-lock`](../grid-lock/index.html) | Sliding-Block Escape Puzzle (DOM board + overlays) | Fixed completion crash, row-3 Exit Gate + escape sparks, tactile drag detents/bumps, Undo + keyboard play, 20 BFS-verified levels w/ Grid Pillars & mechanical audio | ✅ Complete |
| **Done** | [`bit-breaker`](../bit-breaker/index.html) | Coin-Op Brick Breaker (Instant canvas overlay) | Fixed `1/60` sub-stepped HiDPI engine, normalized paddle bounce, touch-drag controls, 10 stages (armored/explosive/bumper bricks), 6 power-up capsules, pentatonic `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`gravity-drop`](../gravity-drop/index.html) | Endless Vertical Dodger (Instant canvas overlay) | Fixed `1/60` HiDPI engine, Gravity Shear Streams, Singularity/Repulsor Cores, Sliding Phase Gates, Polarity Inverters, Risk-Dive/Graze `×5` multiplier, velocity-reactive `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`parallax-runner`](../parallax-runner/index.html) | 3-Plane Endless Runner (Instant canvas overlay) | Fixed `1/60` HiDPI engine, fair Sector Director, Sync Shards & Phase Sync `×5` multiplier, depth-of-field trails, mobile touch buttons, Z-depth-filtered `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`pixel-maze`](../pixel-maze/index.html) | Progressive Labyrinth Climb (In-canvas screens) | Offscreen HiDPI wall cache + twilight fog (Lv3+), live HUD, Ariadne breadcrumbs, smooth key-hold & corridor-gliding touch, Sonar Pulse, Data Keycards & Laser Gates, Warp Vents, cavern `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`rogue-signal`](../rogue-signal/index.html) | Deep-Space Deckbuilder (Multi-screen probe console) | Fixed `Power Cycle` hand-splice & enemy debuff bugs, Deck/Draw/Discard inspector modal, `1–9`/`E`/`D`/`M` shortcuts, guarded mid-run auto-save + career stats, SVG beam VFX & popups, radio `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`tower-surge`](../tower-surge/index.html) | Tactical Wave Defense (HUD + build bar + inspector) | Resume vs New Operation w/ 3 Sector Maps, HiDPI `1/60` simulation, `1×/2×` speed & Auto-Send, `First/Strong/Close` target priority, Cryo Stasis Tower (`4`), next-wave preview, turret `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`starfield-survivor`](../starfield-survivor/index.html) | Bullet-Hell Survival (Instant arena launch) | Fixed `900×650` HiDPI `1/60` arena, decoupled WASD/pointer steering, Graze-charged Phase Dash / EMP, Gravity Mines & Comet Lance telegraphs, thruster/graze `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`glyph-decoder`](../glyph-decoder/index.html) | Alien Pattern Cryptograph (Console screen flow) | Smooth `rAF` timer, 3-bar Signal Integrity + diagnostic reveal, 5-streak recovery/Re-Ping Flash, `1–9`/`Backspace`/`R`/`M` keys, D-Lydian harmonic `audio.js`, and SVG card art | ✅ Complete |
| **Done** | [`asteroid-miner`](../asteroid-miner/index.html) | Idle / Active Space Miner (Zero-menu dashboard) | Unified `pointerdown` + Space/Enter, Laser Resonance (`×1.5`–`×3`) w/ glowing fissures, 5 evolving asteroid tiers, 8h offline earnings, Sector Jump prestige w/ Exo-Crystals, clickable HiDPI comets (`×5` frenzy / showers), geological `audio.js`, and SVG card art | ✅ Complete |

---

## 3. Completed Upgrades (Reference History)

### 1. Warp Chess (`warp-chess/`) — ✅ Complete
- [x] **Session 1:** Deterministic synchronous warp engine, animation input lock, portal-exit previews, and `#captured-pieces` material bar.
- [x] **Session 2:** Time-budgeted warp-aware chess AI (`ai.js`) across 3 tiers + move history / undo.
- [x] **Session 3:** Procedural `audio.js`, warp beam SVG animations, keyboard navigation, 6 seeded Warp Puzzles, custom SVG card art, and `EARLY ACCESS` removal.

### 2. Cyber Pong (`cyber-pong/`) — ✅ Complete
- [x] **Session 1:** Fixed `FRAME_DT = 1/60` sub-stepped physics, HiDPI `renderer.js`, and mouse + dual-zone touch paddle controls.
- [x] **Session 2:** 5 mid-court power-up anomalies, 3-tier AI, and Arcade/Classic ruleset toggle.
- [x] **Session 3:** Procedural `audio.js`, chromatic goal shockwaves, guarded `localStorage` stats, and custom SVG card art.

### 3. Neon Snake (`neon-snake/`) — ✅ Complete
- [x] **Session 1:** 2-step FIFO turn queue, HiDPI canvas with sub-tick interpolation, and grid variations.
- [x] **Session 2:** Procedural `audio.js` with speed-reactive pulsing synth beat, combo multiplier orbs, particle bursts, and custom SVG card art.

---

## 4. Tailored Per-Game Upgrade Plans (Remaining 11 Games)

---

### 4. Quantum Checkers (`quantum-checkers/`) — **Tier 1**

#### Current State & Verified Issues
- **Missing Signature Mechanic:** Landing card and `<meta name="description">` promise *"teleportation and entangled pieces"*, yet `game.js` only implements standard 2P checkers with `teleports = { 1: 2, 2: 2 }` and **zero entanglement**.
- **Mandatory Multi-Jump Bug (`game.js` L113 `handleCellClick`):** During a multi-jump capture chain, clicking a different friendly piece switches selection instead of locking the active jumping piece until its capture chain finishes.
- Uses inline `onclick="initGame()"` (`index.html` L33, L53), has no AI opponent (impossible to play solo), no sound effects, and no `localStorage`.

#### Native UX & Tailored Design (No Separate Menu Screen)
- **Keep the Tabletop Board Immediate:** Load straight into the glowing quantum board (`#panel-2` top, `#board` center, `#panel-1` bottom)—do **not** hide the board behind a multi-card mode menu.
- **Inline Opponent & Rules Controls:** Place a sleek opponent pill right inside `#panel-2` (`🤖 AI: Easy / Med / Hard` ↔ `👤 Player 2`) plus a compact `? Rules` popover button and `🔊` mute toggle next to `Restart` in `.arcade-header__right`.
- **True Quantum Entanglement:** Pair 2–3 pieces per side at match start as entangled twins (`α`, `β`, `γ` badges + a subtle glowing SVG quantum tether arc drawn across the board when hovering/selecting either twin):
  - *Quantum Coupled Leap / Phase Shield:* When one entangled twin is promoted to King, its surviving twin also resonates (gains a 1-turn **Phase Shield** immune to capture or instant promotion if on the far half), OR players can spend a turn's Quantum Charge to **Swap** the positions of their two entangled twins—creating mind-bending setups without breaking checkers readability. Document the exact rule in a crisp 3-bullet `? Rules` card.
- **Fix Multi-Jump Lock & Upgrade Teleports:** Lock selection to the jumping piece mid-chain (with pulsing capture rings and an explicit "Chain Jump!" indicator), preview valid teleport landing squares clearly, and replace inline `onclick` with `addEventListener`.
- **Solo AI (`ai.js`):** Negamax / alpha-beta search (3 depths) that evaluates multi-jumps, king promotion, teleport threats, and entangled pairs, with a brief natural `350ms` move delay.

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Tactile glass/slate disc slide & clack, ascending harmonic tones on multi-jump chains, sci-fi phase-shift warble on Teleport/Swap, king-crown chord.
- **Visuals:** Smooth CSS/FLIP piece slide & jump-arc animations, SVG entanglement tether overlay above `#board`, captured piece counters inside `#panel-1`/`#panel-2`.
- **Storage:** `arcade.quantum-checkers.stats` (wins/losses), `arcade.quantum-checkers.settings` (opponent choice), `arcade.quantum-checkers.muted`.

#### Session Checklist
- [x] **Session 1:** Fix mandatory multi-jump lock, remove inline `onclick`, implement Quantum Entanglement pairs + SVG tether overlay + smooth piece slide/teleport animations, and add `? Rules` popover.
- [x] **Session 2:** Add inline `1P vs AI (Easy/Med/Hard) / 2P` opponent toggle in `#panel-2`, build bounded negamax `ai.js`, add procedural `audio.js` + header mute, guarded `localStorage`, and custom `240×160` SVG card thumbnail.

---

### 5. Grid Lock (`grid-lock/`) — **Tier 1**

#### Current State & Verified Issues
- **Genre:** Sliding-block spatial escape puzzle (Rush Hour style: slide horizontal `axis: 'h'` and vertical `axis: 'v'` blocks inside a `6×6` `#game-board` to slide the orange `isTarget: true` block out).
- **Blocking Crash Bug (`game.js` L76–79):** `loadLevel(index)` calls `showOverlay(overlayGameComplete)` when `index >= LEVELS.length`—neither identifier exists (`showPanel` is used everywhere else), throwing an uncaught `ReferenceError` after Level 3.
- **Thin Content & Missing Goal Affordance:** `levels.js` only has **3 levels**, and `#game-board` has a solid uniform border on all four sides with no visible **Exit Gate** on row 3 (`y = 2`), so new players can't immediately see *where* the orange block escapes.
- Missing Undo (`Z`), move-par star ratings, keyboard block selection/sliding, and mechanical sound effects.

#### Native UX & Tailored Design (Keep Existing DOM Board & Overlay Manager)
- **Preserve Existing Layout:** Keep `#hud`, `#game-board`, `#overlay-manager` (`#panel-start`, `#panel-win`, `#panel-levels`, plus a real `#panel-complete` for finishing all levels), and bottom `.controls-row`—do **not** add a Gravity Wars mode bar or endless mode clutter.
- **Tactile Sliding-Block Feel:**
  - Carve a glowing **Exit Gate notch & chevron beacon** on the right wall of row 3 (`y = 2`) of `#game-board`. When the target block reaches clear path to the exit, smoothly animate it **zooming out through the gate** with celebration sparks before `#panel-win` appears!
  - Upgrade pointer dragging: track continuous smooth `transform` movement along the block's axis within `[minFree, maxFree]`, add subtle magnetic grid-cell snap detents, and trigger a crisp directional micro-bump + flash if dragged against a blocking piece.
  - Add **`↶ Undo` (`Z` / `Backspace`)** in `.controls-row`, **Move Par & 1–3 Star Ratings** per puzzle (shown in `#panel-win` and on `#levels-grid` tiles), and full keyboard support (`Tab`/Arrows or click-to-select + Arrow keys to slide).
- **Rich 20-Level Handcrafted Campaign (`levels.js`):**
  - Expand from 3 levels to **20 progressive, BFS-verified levels** (guaranteed solvable with exact optimal move counts used to set 3-star pars), progressing from 4-move intro puzzles to 25+ move grandmaster jams, introducing immovable **Grid Lock Pillars (`1×1` static obstacles)** in later stages for fresh spatial puzzles.

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Subtle mechanical magnetic tick as a block crosses each grid line while dragging, satisfying heavy detent clack on release, muted thud when blocked, electric gate-unlock + whoosh when the orange block escapes.
- **Visuals:** Beveled cyber-acrylic block styling with axis grip grooves (so horizontal vs vertical constraint is readable at a glance even without color), exit laser indicator.
- **Storage:** `arcade.grid-lock.progress` (`{ unlocked, scores, stars }` inside `try...catch`), `arcade.grid-lock.muted`.

#### Session Checklist
- [x] **Session 1:** Fix `loadLevel` completion `ReferenceError` (`#panel-complete`), add visible row-3 Exit Gate + target escape animation, upgrade tactile drag detents/collision bumps, add Undo (`Z`) + keyboard controls, and par/star tracking.
- [x] **Session 2:** Author & BFS-verify 20 progressive sliding-block levels (including static Grid Pillars in later stages), add mechanical `audio.js` + mute button, and upgrade `arcade/index.html` card thumbnail to custom `240×160` SVG.

---

### 6. Bit Breaker (`bit-breaker/`) — **Tier 2**

#### Current State & Verified Issues
- **Physics & Timestep Bugs (`game.js`):** `update(dt)` (`L276`) receives `dt` but ignores it completely (runs 2×–4× too fast on high-refresh monitors). Paddle bounce (`L333–347`) sets `b.dx = hitOffset * b.speed * 1.5` without re-normalizing `[dx, dy]`, causing edge hits to spike ball velocity wildly.
- **Zero Touch Support & Missing Backdrop:** Only listens to mouse `mousemove` and `Space`; unplayable on phones/tablets. Missing `.bg-grid`/`.orb` background elements and `user-scalable=no`.
- **Flat Breakout Loop:** Only basic 1-hit bricks and 2 power-ups (`WIDE`, `MULTIBALL`), plus unguarded `localStorage` calls (`L30`, `L209`).

#### Native UX & Tailored Design (Pure Coin-Op Breakout Flow)
- **Keep Instant Overlay UX:** Keep the classic arcade stage view (`#hud` + `#game-stage` with `#start-overlay`, `#level-overlay`, `#game-over-overlay`)—click, tap, or press `Space` to launch the ball directly off the paddle! Zero menu screens or mode bars.
- **True Breakout Depth & Stage Variety (`levels.js`):**
  - Fix fixed-timestep `1/60` physics with sub-stepped swept brick/paddle collisions and normalized reflection angles (±62° max, affected subtly by paddle momentum).
  - Add universal controls: touch-drag anywhere on/below canvas + tap-to-release ball, smooth mouse tracking, and `←/→` / `A/D` keys.
  - Design **10 distinct neon brick formations** featuring **2–3 Hit Armored Bricks** (metallic glint + fracture lines), **Explosive Core Bricks** (detonate adjacent 3×3 bricks), and **Indestructible Ricochet Bumpers**.
  - Expand falling power-up capsules: **Magnet Catch** (catch & re-aim ball), **Twin Laser Turrets** (click/tap/auto-fire plasma bolts from paddle edges), **Phase Fireball** (plows straight through bricks without bouncing), **Safety Barrier** (1-hit bottom laser floor), Wide Paddle, and Multiball.

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Rising pentatonic synth notes as consecutive bricks break without touching the paddle (making long upper-wall bounces musical and euphoric!), metallic clang on armored bricks, explosive sub-boom on core bricks, laser pew.
- **Visuals:** Restore `.bg-grid`/`.orb`, HiDPI canvas scaling, brief `35ms` micro-hitstop on explosive chain reactions, glowing ball ribbons, paddle thruster tilt.
- **Storage:** `arcade.bit-breaker.best-score` (preserving existing key safely in `try...catch`), `arcade.bit-breaker.highest-stage`, `arcade.bit-breaker.muted`.

#### Session Checklist
- [x] **Session 1:** Restore `.bg-grid`/`.orb`, fix `1/60` sub-stepped physics & normalized paddle reflection, scale canvas to HiDPI, add touch-drag/tap controls, and guard `localStorage`.
- [x] **Session 2:** Build 10 stage layouts with Armored/Explosive/Bumper bricks + 6 classic capsules (Laser, Magnet, Fireball, Safety Floor, Wide, Multiball), rising-combo `audio.js`, and custom `240×160` SVG card thumbnail.

---

### 7. Gravity Drop (`gravity-drop/`) — **Tier 2**

#### Current State & Verified Issues
- **Broken Card Hook (`index.html` L65):** Card copy promises *"Dodge shifting gravity fields"*, yet `game.js` only scrolls plain horizontal bars with static gaps.
- Fixed `400×600` non-HiDPI canvas and unscaled per-frame `fallSpeed` (runs too fast on 120Hz+ screens), with zero audio.

#### Native UX & Tailored Design (One-Tap Endless Freefall)
- **Keep Instant Endless Flow:** Preserve the fast `#overlay-start` ("Press any key or tap to start") → immediate descent → `#overlay-gameover` 1-tap retry and mobile `◀ ▼ ▶` controls (plus direct touch-drag/tilt-feel steering). **No** mode switcher or separate menu.
- **Make "Shifting Gravity Fields" Real Inside the Core Descent:**
  - **Gravity Shear Streams:** Horizontal bands of animated neon chevrons/particles that push the falling orb left or right, requiring counter-steering or riding the current into offset gaps.
  - **Singularity Cores & Repulsor Nodes:** Floating gravitational orbs between barrier layers that visibly bend your fall trajectory with pulsing field rings.
  - **Shifting Phase Gates:** Barriers whose gap slides smoothly or flips polarity when passing through an inverter ring.
  - **Risk-Dive (`▼` / `S` / `↓`) & Near-Miss Graze:** Skimming barrier edges or boosting downward through tight gaps ignites an **Overvelocity Multiplier** (`×2`..`×5`) with stretching speed-lines and blazing plasma trail.

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Dynamic low-pass wind/thruster rush that opens its filter cutoff when Risk-Diving (`▼`), magnetic hum near gravity cores, crisp graze zap, shatter impact on crash.
- **Visuals:** Crisp HiDPI canvas with fixed `1/60` timestep, field-line distortion around gravity cores, speed-lines at high multiplier, floating `+GRAZE!` sparks.
- **Storage:** `arcade.gravity-drop.high-score`, `arcade.gravity-drop.best-depth` (guarded `try...catch`), `arcade.gravity-drop.muted`.

#### Session Checklist
- [x] **Session 1:** Upgrade to fixed `1/60` timestep & HiDPI canvas; implement Gravity Shear Streams, Attractor/Repulsor Cores, sliding gates, and Risk-Dive / Near-Miss Graze multiplier.
- [x] **Session 2:** Add velocity-reactive procedural `audio.js` + header mute button, warp/speed-line VFX polish, and custom `240×160` SVG card thumbnail.

---

### 8. Parallax Runner (`parallax-runner/`) — **Tier 2**

#### Current State & Verified Issues
- **Unfair Obstacle Spawning (`game.js` L128–141):** `spawnObstacle(li)` runs independently on Foreground, Midground, and Background planes with zero cross-plane coordination—creating unavoidable 3-layer brick walls.
- Frame-rate dependent (`frameCount++`, `speed`, jump gravity per rAF frame), unguarded `localStorage` (`L56`, `L534`), zero visible mobile buttons, and zero audio.

#### Native UX & Tailored Design (Pure 3-Plane Depth Runner)
- **Keep Immediate Skyline Overlay:** Keep `#overlay-start` floating right over the live scrolling 3-layer parallax world ("Press any key or tap to start") and instant retry—**no** mode bar or menu cards.
- **Fair Choreographed Wave Spawner:** Replace independent random timers with a pattern-aware **Sector Director** that guarantees at least one reachable lane/jump route across `BG` / `MID` / `FG` at all times, weaving breadcrumb trails of **Sync Shards** that teach players satisfying mid-air plane-switches (`Jump` → `Switch Layer` mid-arc!).
- **True Depth-of-Field Visuals & Controls:**
  - Differentiate the 3 planes unmistakably on a HiDPI canvas: distant atmospheric cyan-violet skyline (`BG`), crisp mid-scale neon track (`MID`), and bold foreground silhouettes with subtle foreground parallax pillars (`FG`), plus a ghost afterimage ribbon zooming between planes on `W/S` or `↑/↓`.
  - Add clean, thumb-friendly mobile touch buttons (`▲ Deeper`, `Jump`, `▼ Closer`) alongside swipe/tap and keyboard play.

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Signature **Z-Depth Filter Effect**—shifting to `BG` applies a warm, atmospheric reverb/low-pass synth tone; `MID` plays crisp balanced pulse; `FG` brings punchy bright high-hats/presence, plus pitch-shifted plane-zip whooshes and shard chimes!
- **Storage:** `arcade.parallax-runner.high-score` (wrapped in `try...catch`), `arcade.parallax-runner.muted`.

#### Session Checklist
- [x] **Session 1:** Build fair cross-layer wave spawner + Sync Shards, convert jump/scroll physics to fixed `1/60` timestep, guard `localStorage`, and add responsive mobile touch controls.
- [x] **Session 2:** Upgrade HiDPI depth-of-field renderer & plane-shift zoom trails, add Z-depth-filtered `audio.js` + mute button, and create custom `240×160` SVG card thumbnail.

---

### 9. Pixel Maze (`pixel-maze/`) — **Tier 2**

#### Current State & Verified Issues
- **60fps Render Bottleneck (`game.js` L140–218):** Redraws every static maze wall with `ctx.shadowBlur` on every animation frame, bogging down larger (`30×30`–`40×40`) levels.
- **Blind Gameplay & Fatiguing Touch Controls:** Zero live HUD (level, timer, and steps are invisible while playing), and touch swipes only move **1 single cell per swipe**—requiring dozens of repetitive swipes down a single straight hallway on Level 10+.

#### Native UX & Tailored Design (Progressive Labyrinth Descent)
- **Keep Level-Climb Identity:** Preserve its clean level-by-level progression (`Level 1` `8×8` upward with `#screen-start` and `#screen-complete` overlays)—do **not** replace it with a multi-mode menu. Add a compact live `#hud` bar above the canvas (`Level`, `Steps`, `Time`, `Sonar`).
- **Effortless Exploration & Navigation:**
  - **Offscreen Static Wall Cache:** Render the static neon maze walls + glow onto an offscreen HiDPI canvas once per level/resize and composite in `O(1)` per frame.
  - **Smart Corridor Glide & Smooth Key-Hold:** Swiping or tapping a direction glides smoothly down straight passages/corners and stops automatically at multi-way junctions (while holding Arrow/WASD steps continuously with silky sub-cell tweening), leaving a faint glowing Ariadne breadcrumb trail along visited paths so dead-ends are easy to read.
  - **Make Deeper Levels Exciting:** Introduce **Sonar Pulse (`Space` / HUD button)** that sends a gorgeous expanding cyan ring temporarily illuminating fogged walls around you, plus **Data Keycards & Locked Laser Gates** and **Linked Warp Vents** starting from Level 4+ so larger mazes have real landmarks and discovery moments!

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Soft crystalline footstep ticks, resonant submarine-like Sonar Ping echo, laser-gate power-down hum when grabbing a keycard, harmonic portal chord on exit.
- **Storage:** `arcade.pixel-maze.highest-level` (preserving existing key), `arcade.pixel-maze.best-stats`, `arcade.pixel-maze.muted`.

#### Session Checklist
- [x] **Session 1:** Implement offscreen HiDPI wall caching, live HUD (`Level`, `Steps`, `Time`, `Sonar`), breadcrumb path trail, and smooth key-hold + junction-gliding touch movement.
- [x] **Session 2:** Add Sonar Pulse wave mechanic, Keycard Laser Gates & Warp Vents on deeper levels, atmospheric `audio.js` + mute button, and custom `240×160` SVG card thumbnail.

---

### 10. Rogue Signal (`rogue-signal/`) — **Tier 3**

#### Current State & Verified Issues
- **Hand-Splice Bug (`engine.js` `playCard()` L277–302):** Calls `resolveCardEffect(card, targetEnemyUid)` at `L289` *before* splicing `cardIdx` out of `state.hand` at `L292`. Playing `Power Cycle` (`discardHand: true, draw: 4`) discards the whole hand, draws 4 new cards, and then `L292` deletes one of the newly drawn cards at `cardIdx` and pushes a duplicate `Power Cycle` into `discardPile`!
- **Missing Deckbuilder Essentials:** Clicking `#draw-pile-info`, `#discard-pile-info`, or `#hud-deck` does nothing (players cannot inspect remaining/discarded cards), and refreshing the tab wipes the entire run (`zero localStorage`).

#### Native UX & Tailored Design (Deep-Space Probe Console)
- **Preserve Existing Multi-Screen Architecture:** Keep `RSData` / `RSEngine` / `RSRender` / `RSGame` and the existing `#screen-title` (radio dish art) → `#screen-map` → `#screen-combat` / shop / rest / event screens intact! Do **not** add any external mode bar.
- **Tactical Deckbuilder QoL & Combat Juice:**
  - Fix `playCard()` by removing the played card from `state.hand` by `uid` *before* resolving effects, then routing it cleanly to `discardPile` (or exhaust) afterward.
  - Make `#draw-pile-info` (shown shuffled), `#discard-pile-info`, and `#hud-deck` clickable to open a clean **Signal Deck Inspector modal**, and add plain-English hover/tap tooltips on enemy intents and status icons.
  - Add **Mid-Run Auto-Save** (`arcade.rogue-signal.run-save`) so `#screen-title` shows **"Resume Transmission (Sector X)"** alongside **"New Transmission"**, plus career run stats (`wins`, `best sector`, `signal mastery`).
  - Add tactile card UX: smooth card hover lift + `1–9` number-key shortcuts to play cards from hand (`E` to End Turn), directional radio/laser/EMP pulse animations between the probe bar and targeted enemies, and floating damage/shield popups.

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Authentic deep-space probe aesthetic—subtle analog telemetry clicks on card hover/draw, crisp radio-burst / laser / shield-hum synthesis per card type, warning radar ping on heavy enemy intent, warm harmonic chord on sector clear.
- **Storage:** `arcade.rogue-signal.run-save`, `arcade.rogue-signal.career`, `arcade.rogue-signal.muted`.

#### Session Checklist
- [x] **Session 1:** Fix `playCard()` `Power Cycle` hand-splice bug, add clickable Draw/Discard/Deck inspector modal, `1–9`/`E` keyboard shortcuts, and guarded mid-run auto-save + Resume on `#screen-title`.
- [x] **Session 2:** Add combat signal/beam VFX & floating damage numbers, deep-space radio `audio.js` + header mute button, and custom `240×160` SVG card thumbnail.

---

### 11. Tower Surge (`tower-surge/`) — **Tier 3**

#### Current State & Verified Issues
- **Save Lockout UX (`game.js` L60–62):** When `arcade.tower-surge.save` exists, `#btn-start` is renamed `"Resume Campaign"` with **no `"New Game"` button** anywhere until you intentionally lose.
- Single hardcoded `PATH_WAYPOINTS` map, fixed non-HiDPI canvas, unguarded `localStorage.getItem` (`L22`), only 3 towers (`Pulse`, `Spark`, `Nova`), no `1×/2×` wave speed toggle, and no tower targeting priority.

#### Native UX & Tailored Design (Tactical Command Deck)
- **Preserve Existing Tactical Layout:** Keep `#hud`, `#game-canvas`, `#tower-bar`, `#tower-info` inspector, and `#overlay-start` (`TS` namespace)—no Gravity Wars mode bar!
- **Natural Tower Defense Upgrades Inside Existing Panels:**
  - In `#overlay-start`, show **Resume Wave X** when a save exists *plus* a clean **New Operation** section with **3 selectable Sector Maps** (*Serpentine Core*, *Dual Switchback*, *Spiral Conduit*—previewed as mini neon path thumbnails).
  - Right inside `#tower-bar`, add a **4th Cryo Stasis Tower (`hotkey 4`)** (slows glitch enemies in an aura, creating real synergy with `Nova` AoE and `Spark` rapid-fire) and a compact **`1× / 2×` Speed** button + **Auto-Send** toggle next to `Send Wave`.
  - Right inside `#tower-info` (when clicking any placed tower), add compact **Target Priority pills (`First` · `Strong` · `Close`)** and total damage dealt readout.
  - Scale `renderer.js` to HiDPI and show a subtle next-wave enemy archetype preview chip (`Fast`, `Armored`, `Boss`) on the `Send Wave` button.

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Distinct synthesized turret signatures (crisp cyan Pulse bolt, electric Spark crackle, deep Nova shock-thump, crystalline Cryo chime), placement/upgrade servo click, wave-incoming synth horn.
- **Storage:** `arcade.tower-surge.save` (wrapped in `try...catch`), `arcade.tower-surge.best-scores` (per map), `arcade.tower-surge.muted`.

#### Session Checklist
- [x] **Session 1:** Fix Resume vs New Game flow with 3 selectable Sector Maps in `#overlay-start`, guard `localStorage`, upgrade `renderer.js` to HiDPI, and add `1×/2×` speed + `#tower-info` Targeting Priority (`First/Strong/Close`).
- [x] **Session 2:** Add 4th Cryo Stasis Tower (`4`), next-wave enemy preview, procedural turret `audio.js` + header mute button, and custom `240×160` SVG card thumbnail.

---

### 12. Starfield Survivor (`starfield-survivor/`) — **Tier 3**

#### Current State & Verified Issues
- **Viewport-Size Difficulty Exploit (`game.js` L84–89):** `resizeCanvas()` sets logical arena dimensions directly to `container.clientWidth × clientHeight`, making phone screens cramped and large monitors trivially spacious.
- **Input Conflict (`game.js` L199–205):** `WASD`/Arrow keys nudge `mouseX` while pointer lerp pulls against it.
- Purely passive dodging (graze count is tracked on Game Over `#go-graze`, yet grazing grants zero active ability in-game!), unguarded `localStorage` (`L17`), and zero audio.

#### Native UX & Tailored Design (Pure Bullet-Hell Survival Arena)
- **Preserve Instant Launch Flow:** Keep `#screen-title` ("Launch") → full-bleed canvas HUD → `#screen-gameover` ("Try Again")—zero external mode bars or menus.
- **Turn Near-Misses Into Active Gameplay:**
  - Standardize on a fixed logical arena (`900×650`) scaled cleanly via `devicePixelRatio` HiDPI so survival difficulty is 100% fair on every screen.
  - Separate `WASD`/Arrow velocity steering cleanly from pointer/touch follow (switching seamlessly based on whichever input moved last).
  - **Graze-Charged Phase Dash / EMP Shockwave (`Space` / Shift / double-tap / touch button):** Grazing close to cosmic debris arcs electricity into your ship's **Surge Ring**; once charged, triggering Phase Dash makes the ship briefly invulnerable in a streak of afterimages and vaporizes nearby projectiles for bonus points!
  - Add readable threat telegraphs on the canvas perimeter (red lock-on vector lines before high-speed comet lances, pulsing gravity mines) so deaths always feel fair.

#### Audio, Visual Polish & Persistence
- **Audio (`audio.js`):** Electric crackle spark on every Near-Miss Graze (escalating pitch on rapid grazes!), bass-drop Phase Dash shockwave, pickup shimmer, hull-breach power-down.
- **Storage:** `arcade.starfield-survivor.high-score` (guarded `try...catch`), `arcade.starfield-survivor.muted`.

#### Session Checklist
- [x] **Session 1:** Standardize fixed logical arena + HiDPI scaling, decouple keyboard vs pointer steering, guard `localStorage`, and add Graze-Charged Phase Dash / EMP + perimeter threat telegraphs.
- [x] **Session 2:** Build procedural `audio.js` (graze sparks, thruster hum, EMP boom) + header mute button, ship afterimage/thruster VFX polish, and custom `240×160` SVG card thumbnail.

---

### 13. Glyph Decoder (`glyph-decoder/`) — **Tier 3**

#### Current State & Verified Issues
- **Harsh Instant-Fail & Zero Feedback (`game.js` L352–358):** A single wrong glyph immediately ends the entire run without ever showing which glyph in `INTERCEPTED SIGNAL` you missed.
- Uses `100ms` `setInterval` for the countdown bar (`L263–270`), lacks keyboard shortcuts (`1–9`, `Backspace`, `Enter`), and is completely silent despite being a sequence-memory puzzle.

#### Native UX & Tailored Design (Synesthetic Alien Signal Console)
- **Keep Existing Cryptographic Console:** Keep `#hud` + `#screen-title` → `#screen-game` (`INTERCEPTED SIGNAL`, `YOUR DECODE`, `GLYPH LIBRARY`) → `#screen-gameover` exactly as its cohesive interface—do **not** bolt on a mode switcher!
- **Musical Alien Synesthesia & Fair Signal Integrity:**
  - **Harmonic Glyph Palette (`audio.js`):** Assign each glyph in the active palette a resonant crystalline pentatonic/lydian synth tone. During the memorize reveal, sweep across the pattern playing its melodic motif; when the player clicks/keys glyphs into `YOUR DECODE`, play each glyph's tone back! Sound turns pattern decoding from dry memorization into tactile music.
  - **Signal Integrity (3 Shield Bars) & Diagnostic Reveal:** Display 3 compact `SIGNAL INTEGRITY` bars in the console header. Submitting a mismatch loses 1 bar, highlights the wrong slot(s) vs the true expected glyph(s) for `1.2s` so the player gets clear visual closure, and lets the transmission continue until all 3 bars are lost. Every 5-streak restores 1 lost Integrity bar (or grants a **Re-Ping Flash** button that briefly pulses hidden slots!).
  - Replace `setInterval` with smooth `requestAnimationFrame` delta timing, and add crisp **keyboard badges (`1`–`9`)** on `#palette-glyphs` + `Backspace` (undo last slot), `Escape` (clear), and `Enter` / `Space` (submit).

#### Persistence
- `arcade.glyph-decoder.best-score` (preserving existing key), `arcade.glyph-decoder.best-streak`, `arcade.glyph-decoder.muted`.

#### Session Checklist
- [x] **Session 1:** Replace `setInterval` with smooth `rAF` timer, add 3-bar Signal Integrity + mismatch diagnostic reveal + 5-streak Signal Re-Ping/recovery, and wire `1–9` / `Backspace` / `Enter` keyboard play.
- [x] **Session 2:** Build harmonic glyph-motif `audio.js` + header mute button, polish hologram scanline/decode animations, and upgrade `arcade/index.html` card thumbnail to custom `240×160` SVG.

---

### 14. Asteroid Miner (`asteroid-miner/`) — **Tier 3**

#### Current State & Verified Issues
- **Duplicate Event Binding (`game.js` L463–464):** Attaches both `click` and `touchstart` on `#asteroid` instead of unified `pointerdown`.
- Missing core idle-clicker pillars: zero **Offline Progress** calculation when returning later, zero **Prestige / Sector Jump** mechanic once upgrades plateau, zero **Reset Save** option, minimal active-play spice, and zero audio.

#### Native UX & Tailored Design (Zero-Menu Space Mining Rig)
- **Keep Zero-Menu Instant Dashboard:** Drop straight into `#game-container` with the spinning `#asteroid` and `#upgrades-panel`—**never** add a title screen or mode bar! Add subtle utility controls (`🔊`, `⚙ Reset`) in `.arcade-header` and reveal a glowing **Warp to New Asteroid Belt (Prestige)** panel inside the dashboard once Depth/Credits reach threshold.
- **Satisfying Active + Idle Loop:**
  - Unify asteroid tapping on `pointerdown` (`touch-action: manipulation`) with directional mineral particles flying from the tap point into `#hud-credits` and evolving asteroid visual tiers (Rocky → Crystalline Cyan → Molten Core → Quantum Singularity) as Depth increases.
  - **Laser Resonance Heat Bar:** Rapid clicking builds beam resonance (`×1.5` → `×2` → `×3 OVERDRIVE`) with glowing molten cracks across `#asteroid-body`!
  - **Drifting Golden/Plasma Comets:** Periodically drift a rare glowing anomaly across `#starfield-canvas`; clicking it before it exits triggers a mineral shower or `15s` `×5` frenzy.
  - **Offline Earnings & Sector Jump Prestige:** Guard all `arcade.asteroid-miner.save` I/O in `try...catch`, award capped offline CPS on page load via a clean `#toast-area` summary, and allow **Sector Jump** resetting rigs/credits in exchange for permanent ** Exo-Crystal (+% global yield)** multipliers.

#### Audio & Persistence
- **Audio (`audio.js`):** Tactile geological pick/laser crunch with subtle random pitch variation (so rapid clicking never fatigues the ear!), rising crystalline chime on Overdrive resonance, radar ping when a rare comet enters `#starfield-canvas`, mechanical servo chime on upgrade purchase.
- **Storage:** `arcade.asteroid-miner.save` (preserving existing key structure + `lastSavedAt`, `prestigeCrystals`), `arcade.asteroid-miner.muted`.

#### Session Checklist
- [x] **Session 1:** Unify `pointerdown` multi-tap input, add Laser Resonance combo bar, evolving asteroid visual tiers, Welcome-Back offline earnings toast, Reset Save confirmation, and Sector Jump prestige loop.
- [x] **Session 2:** Add clickable drifting comets on `#starfield-canvas` (HiDPI), non-fatiguing geological/laser `audio.js` + header mute toggle, and custom `240×160` SVG card thumbnail.

---

## 5. Suite-Wide Shared Notes & Reusable Session Prompt

### Starter Template & Landing Cards
1. **Starter Template (`.templates/arcade-game/`):** Keep the starter template minimal and genre-neutral—only include low-level utilities (`Store` `try...catch` JSON wrapper, HiDPI canvas helper, optional gesture-safe `AudioContext` + header mute button), **without** prescribing `.mode-bar` or multi-card menus.
2. **Landing Card Thumbnails (`index.html`):** Whenever a game finishes its final session, replace its placeholder emoji/CSS thumbnail with a custom `<svg viewBox="0 0 240 160">` illustration tailored to that game's visual identity.

### Reusable Prompt for Future Upgrade Sessions
Paste this into a fresh conversation to tackle the next game (or specify a game folder):

```text
Read @_ideas/arcade-quality-roadmap.md. Pick the next game with unchecked `- [ ]` sessions (or the game I specify) and inspect its existing files first.

IMPORTANT — Tailor to THIS game's genre and existing UI:
- Do NOT copy Gravity Wars' `<section class="menu">` cards or `.mode-bar` toolbar.
- Do NOT invent filler modes. Keep and elevate the game's own natural UX flow (e.g. instant translucent canvas overlay for arcade action, board-first UI for tabletop, console/dashboard screens for strategy/puzzle/idle) as specified in its section of `_ideas/arcade-quality-roadmap.md`.
- Put the audio mute toggle (`M` shortcut + button) cleanly in `.arcade-header` or the game's existing control bar.

Scope & Verification:
1. Execute all remaining sessions if the game has 1–2 sessions left (or Sessions 1 & 2 if it has 3).
2. When completing the game's FINAL session, upgrade its card thumbnail in `arcade/index.html` (and `arcade/landing.css` if needed) to a bespoke `<svg viewBox="0 0 240 160">` scene capturing THIS game's unique look.
3. Add or increment `?v=<N>` query parameters on all modified local CSS/JS `<link>` and `<script>` tags in the game's `index.html` (and on `landing.css` in `arcade/index.html` if modified) to prevent stale GitHub Pages browser caching.
4. Mark completed `- [x]` checkboxes in `_ideas/arcade-quality-roadmap.md`.
5. Run `node --check` on all JS files in that game's folder, verify all referenced DOM IDs exist in its `index.html`, and run `python scripts/check.py`.
```
