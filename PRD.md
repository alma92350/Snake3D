# Snake3D — Product Requirements Document

| | |
|---|---|
| **Status** | Draft v0.1 |
| **Date** | 2026-12-09 |
| **Repo** | alma92350/snake3d |
| **Platform** | Desktop + mobile browsers, static hosting (GitHub Pages) |

## 1. Summary

Snake3D is a first-person 3D take on the classic Snake. The player "is" the snake's head: the camera sits at the head and looks along the direction of travel. The player steers (turn left/right, pitch up/down) through a 3D arena, eats food to grow, avoids walls, obstacles and their own tail, and progresses through multiple levels of increasing difficulty. Scores are stored locally in the browser. The game is pure HTML/CSS/JS, has no backend, and is deployed as a static site from GitHub.

## 2. Goals and non-goals

### Goals
- G1. A fun, readable first-person snake experience that is playable within 5 seconds of opening the page.
- G2. Multiple levels (≥ 10) with a clear difficulty curve and distinct arena layouts.
- G3. Persistent local scoreboard (top scores, per-level bests) using browser storage.
- G4. Zero server: everything runs client-side; deployable by pushing to GitHub (GitHub Pages).
- G5. Stable 60 FPS on a mid-range laptop and 30+ FPS on a mid-range phone.

### Non-goals (v1)
- Online multiplayer, accounts, or a global leaderboard (no server).
- Native apps, VR/WebXR support.
- Level editor and user-generated levels (candidate for v2).
- Monetisation, analytics, or any third-party tracking.

## 3. Target users

Casual players (all ages) who know Snake and want a fresh twist; desktop users with keyboard/mouse and mobile users with touch. No sign-up, no install.

## 4. Core gameplay

### 4.1 Camera and perspective
- First-person camera attached to the snake's head, slightly forward of the head mesh, FOV 75° (configurable 60–100°).
- Smooth camera turning (interpolated, ~100 ms) to avoid nausea; no head-bob.
- Optional toggle: third-person chase camera (accessibility / motion comfort).
- A small minimap / radar (toggleable) showing arena top-down with head, tail, food and obstacles, since first-person visibility of the tail is limited.

### 4.2 Movement model
- The snake moves continuously forward at a constant speed (level-dependent) on a **discrete grid** (e.g. 20×20×20 cells for 3D levels, cell = 1 unit). Grid-based logic keeps collision exact and the behaviour faithful to Snake; rendering interpolates between cells.
- Steering is relative to the head (true "driving"): **yaw left/right** (90° turns) and **pitch up/down** (90° turns), applied at the next cell boundary. Input is buffered (up to 2 queued turns) so quick inputs are never lost.
- The snake cannot reverse into itself (180° turns are not possible by design since inputs are relative).
- Level variants: **2.5D** (movement restricted to the floor plane, yaw only — used in early levels as onboarding) and **full 3D** (yaw + pitch — later levels).

### 4.3 Food and growth
- One main food item (glowing orb) present at a time at a random free cell, never spawned unreachably or inside obstacles.
- Eating food: +1 segment, +score, speed ramps slightly within the level.
- Bonus items (timed, v1.1): golden food (×3 points, expires in 8 s), slow-motion orb, shrink orb.
- Level goal: eat **N** food items to complete the level (N grows with level, e.g. 8 + 2·level).

### 4.4 Collision and lives
- Death on: hitting an arena wall, an obstacle, or the snake's own body.
- Player starts with **3 lives**; on death the snake respawns at the level start with the current level's score preserved and a 2 s invulnerability blink. Game over at 0 lives. (Mode setting: "Classic" = 1 life.)
- Optional "wrap-around walls" level modifier (walls are portals) for some levels.

### 4.5 Levels

| Level | Arena | Speed | Special |
|---|---|---|---|
| 1–2 | 12×12 flat (2.5D), no obstacles | Slow | Tutorial prompts |
| 3–4 | 16×16 flat, a few static pillars | Medium | |
| 5–6 | 16³ full 3D, no obstacles | Medium | Pitch introduced |
| 7–8 | 20³ with walls/pillars/floating blocks | Fast | |
| 9–10 | 20³, moving obstacles, wrap-around walls | Fast | Portals |
| 11+ | Procedurally generated from a seed, increasing density/speed | Faster | Endless mode |

- Levels are defined as **data** (JSON/JS objects): grid size, obstacle cells, spawn point/direction, speed, food target, modifiers. Adding a level must not require engine changes.
- Between levels: a summary screen (score, time, bonus for no deaths) and a "Next level" button.
- Progress (highest unlocked level) is saved locally; levels are unlocked sequentially.

## 5. Controls

| Action | Keyboard | Touch | Gamepad (nice-to-have) |
|---|---|---|---|
| Turn left / right | ← → or A / D | Swipe left/right or on-screen buttons | Left stick / D-pad |
| Pitch up / down | ↑ ↓ or W / S | Swipe up/down | Left stick / D-pad |
| Pause | Esc / P | Pause button | Start |
| Toggle camera / minimap | C / M | HUD buttons | — |

- Option: invert pitch. Mouse steering is optional (v1.1).
- All controls remappable is out of scope for v1.

## 6. Scoring and scoreboard

### 6.1 Scoring
- Food: 10 × level multiplier. Golden food: 30 × level.
- Level-complete bonus: time bonus + "no deaths" bonus + remaining-lives bonus.
- Score is cumulative across levels in a run.

### 6.2 Scoreboard (client-side persistence)
- Stored in `localStorage` under a versioned key (e.g. `snake3d:v1:scores`) as JSON.
- Each entry: `{ name, score, level, date (ISO), durationSec, mode }`.
- Top 10 overall; plus best score and best time per level.
- Player name entered at game over (3–12 chars, sanitized, remembered for next time); default "Player".
- UI: scoreboard screen reachable from the main menu and game-over screen; highlights the newest entry; "Reset scores" with confirmation.
- Robustness: wrap storage access in try/catch (private mode, quota, disabled storage) and fall back to in-memory with a visible notice; validate and sanitize data on load; schema version for future migration.
- Rendering of names must use `textContent` (no `innerHTML`) to avoid XSS from tampered storage.
- Limitation to communicate in UI: scores are per-browser and per-device, and are cleared if the user wipes site data. Optional v1.1: Export/Import scores as a JSON file.

## 7. UX and screens

1. **Main menu** — Play, Level select, Scoreboard, Settings, How to play.
2. **Level select** — grid of levels, locked/unlocked, best score per level.
3. **Game HUD** — score, level, food progress (x/N), lives, speed indicator, minimap, pause button.
4. **Pause overlay** — Resume, Restart level, Quit to menu.
5. **Level complete** — stats, bonus, Next level.
6. **Game over** — final score, name entry, scoreboard position.
7. **Settings** — volume (music/SFX), FOV, camera mode, minimap, invert pitch, reduced motion, quality (low/med/high).

Visual style: neon/synthwave "tron-like" grid arena, glowing food, segmented snake with gradient body, simple particle burst on eating, screen-edge flash on death. Readability over realism: grid lines/depth fog help judge distance in 3D.

Audio: small set of SFX (eat, turn, death, level complete) and a looping track, generated via WebAudio or small compressed files; muted by default until first user interaction (browser autoplay rules) with a visible mute toggle.

## 8. Technical requirements

### 8.1 Stack
- Plain **HTML + CSS + JavaScript (ES modules)**; no build step required to run.
- 3D rendering with **Three.js** (WebGL), vendored in the repo (pinned version, e.g. `vendor/three.module.min.js`) or loaded as a pinned ESM from a CDN with a local fallback. Vendoring is preferred so the game works offline and the deployment is self-contained.
- No framework, no backend, no external network calls at runtime.

### 8.2 Architecture (suggested)
```
/index.html
/css/style.css
/js/
  main.js          // bootstrap, state machine (menu/play/pause/over)
  game.js          // fixed-timestep logic: grid, snake, food, collisions
  render.js        // Three.js scene, camera rig, interpolation, effects
  input.js         // keyboard, touch, gamepad -> intent queue
  levels.js        // level data + procedural generator (seeded RNG)
  storage.js       // scoreboard + settings + progress (localStorage, safe)
  ui.js            // DOM overlays/HUD
  audio.js
/vendor/three.module.min.js
/assets/ ...
/tests/            // logic unit tests (node)
```
- **Logic/render separation**: game logic is pure, deterministic and DOM/WebGL-free (testable in Node); rendering reads state and interpolates.
- Fixed-timestep simulation (tick rate derived from level speed) decoupled from `requestAnimationFrame` rendering.
- Seeded PRNG so procedural levels and food spawns are reproducible (helps tests and bug reports).
- Use instanced meshes for snake segments/obstacles; dispose geometries/materials on level change; avoid per-frame allocations.
- Pause automatically when the tab loses focus (`visibilitychange`).
- Responsive canvas (handles resize and device pixel ratio, capped at 2×).

### 8.3 Performance and compatibility
- Targets: 60 FPS desktop (integrated GPU), ≥30 FPS mid-range phones.
- Browsers: latest 2 versions of Chrome, Firefox, Safari (desktop/iOS), Edge. WebGL2 required, with a clear error message if unavailable.
- Initial payload < 1.5 MB gzipped (incl. Three.js); time-to-playable < 3 s on broadband.

### 8.4 Deployment (serverless, from GitHub)
- Static site served by **GitHub Pages** from the `main` branch (root or `/docs`).
- All asset paths **relative** (the site lives under `/<repo>/`), no absolute `/` URLs.
- ES modules require HTTP(S) (not `file://`); document `python3 -m http.server` for local dev.
- Optional GitHub Actions workflow to deploy on push and run the logic tests; not required for v1.
- Optional: web app manifest + service worker for installable/offline play (v1.1).
- `localStorage` is scoped to the origin (`<user>.github.io`); namespaced keys prevent collisions with other projects on the same origin.

## 9. Non-functional requirements

- **Accessibility**: reduced-motion setting (disables shake/flash, softens camera turns); third-person camera option; color choices with sufficient contrast, food distinguished by shape/animation and not only color; full keyboard operation of menus.
- **Privacy**: no cookies, no tracking, no network requests; only `localStorage` for scores/settings/progress.
- **Security**: sanitize stored data on read; render text via `textContent`; no `eval`; add a restrictive CSP meta tag.
- **Maintainability**: levels as data, small modules, logic unit tests, README with run/deploy instructions.
- **Localization**: English UI for v1; strings centralised for later translation.

## 10. Success metrics (qualitative, no telemetry)

- A new player can start and understand controls in < 30 s (playtest with 5 people).
- Average session ≥ 5 minutes in playtests; ≥ 70% of testers reach level 3.
- No crash/blank screen across the supported-browser matrix.
- Lighthouse performance ≥ 90 on desktop.

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| First-person 3D steering is disorienting; players lose track of the tail/food | Minimap, food direction indicator (edge arrow), grid/fog depth cues, chase-cam option, gentle early levels |
| Mobile touch precision | Large swipe thresholds, input buffering, optional on-screen buttons, slower early speeds |
| localStorage unavailable or wiped | try/catch + in-memory fallback + UI notice; export/import in v1.1 |
| Performance on low-end phones | Quality presets, instancing, capped DPR, simple materials |
| Scores are trivially editable | Accepted: local, casual, no competitive claims; documented limitation |
| Three.js CDN outage | Vendor the library in the repo |

## 12. Milestones

| M | Scope | Exit criteria |
|---|---|---|
| M0 | Repo skeleton, Pages deploy of "hello cube", vendored Three.js | Live URL works from GitHub |
| M1 | Core loop: grid logic, first-person camera, steering, food, growth, collisions on 2.5D level | Playable level 1, logic tests pass |
| M2 | Full 3D (pitch), level data format, levels 1–6, level progression + HUD + minimap | Complete run through 6 levels |
| M3 | Scoreboard, name entry, settings, progress persistence, menus | Scores survive reload; storage-failure path tested |
| M4 | Levels 7–10 + procedural endless mode, audio, particles/polish, touch controls | Cross-browser + mobile pass |
| M5 | Accessibility pass, performance tuning, README, release v1.0 | Success metrics met |

## 13. Acceptance criteria (v1.0)

1. Opening the GitHub Pages URL loads the game with no console errors and no server other than static hosting.
2. First-person camera follows the snake head; left/right/up/down steering works on keyboard and touch.
3. Eating food grows the snake and increases score; hitting walls/obstacles/self costs a life; 0 lives ends the run.
4. At least 10 distinct levels plus an endless mode; completing a level unlocks the next; unlock state persists.
5. Top-10 scoreboard with name, score, level, date persists across reloads and browser restarts (same browser).
6. Storage unavailable → game still playable with a visible notice.
7. Pause on tab blur; settings persist; reduced-motion honoured.
8. Logic unit tests (movement, collision, growth, food spawn, storage validation) pass in Node.

## 14. Open questions

1. Grid-based discrete movement (this PRD's assumption) vs. free continuous 3D movement — which feel is wanted?
2. Is a visible tail/body in first person desired, or should the camera sit "inside" the head with only the minimap for body awareness?
3. Should the "Classic" 1-life mode be the default or the 3-life mode?
4. Is audio in scope for v1, or deferred?
5. Target repo URL/Pages path and whether a custom domain is wanted.
6. Three.js dependency acceptable, or must the game be dependency-free (raw WebGL)?
