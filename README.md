# Snake3D

A first-person 3D Snake game. You drive the snake's head through a 3D arena, eat food, avoid walls, obstacles and your own tail, and work through 10 levels plus an endless mode. Plain HTML + JavaScript (ES modules) with a vendored [Three.js](https://threejs.org/) r170, no build step and no backend. Scores, settings and level progress are kept in the browser's `localStorage`.

See [PRD.md](PRD.md) for the product requirements.

## Play

Live on GitHub Pages: <https://alma92350.github.io/Snake3D/>

| Action | Keyboard | Touch | Gamepad |
|---|---|---|---|
| Turn left / right | ← → or A D | swipe / on-screen buttons | stick / D-pad |
| Pitch up / down (3D levels) | ↑ ↓ or W S | swipe / on-screen buttons | stick / D-pad |
| Pause · camera · minimap | Esc/P · C · M | pause button | Start |

Steering is relative to the head: "left" is always the snake's left, even after pitching.

## Run locally

ES modules need HTTP, not `file://`:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## Tests

```bash
node --test tests/*.test.mjs
```

Game logic (`js/game.js`), level data (`js/levels.js`) and storage (`js/storage.js`) have no DOM or WebGL dependency and are unit-tested in Node.

## Layout

```
index.html          markup + screens
css/style.css
js/game.js          pure, deterministic simulation (grid, steering, collisions)
js/levels.js        level data + seeded procedural generator
js/render.js        Three.js scene, first/third-person camera
js/input.js         keyboard, touch, gamepad
js/storage.js       scoreboard / settings / progress (localStorage, defensive)
js/ui.js            HUD, screens, minimap
js/audio.js         synthesized sound effects
js/main.js          state machine and game loop
vendor/             pinned Three.js (MIT)
```

## Deploy

`.github/workflows/deploy.yml` runs the tests on every push to `main` and publishes the static files to the `gh-pages` branch. In the repository settings, set **Pages → Source → Deploy from a branch → `gh-pages` / root**. All asset paths are relative, so the site works under `/<repo>/`.
