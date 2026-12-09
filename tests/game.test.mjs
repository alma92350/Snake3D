import test from "node:test";
import assert from "node:assert/strict";
import { Game, createRng, turn, pingPong, levelBonus } from "../js/game.js";
import { getLevel, STATIC_LEVELS, generateLevel } from "../js/levels.js";
import { createStore, sanitizeName, sanitizeScore, sanitizeSettings, DEFAULT_SETTINGS, MAX_SCORES } from "../js/storage.js";

const tiny = (over = {}) => ({
  id: 1, name: "t", size: [8, 8, 8], mode: "3d", tickMs: 300, target: 3, wrap: false,
  obstacles: [], movers: [], startLength: 3,
  start: { pos: [4, 4, 5], f: [0, 0, -1], u: [0, 1, 0] },
  ...over,
});

test("turn: yaw and pitch keep an orthonormal frame", () => {
  let f = [0, 0, -1], u = [0, 1, 0];
  let o = turn(f, u, "left");
  assert.deepEqual(o.f, [-1, 0, 0]);
  assert.deepEqual(o.u, [0, 1, 0]);
  o = turn(f, u, "right");
  assert.deepEqual(o.f, [1, 0, 0]);
  o = turn(f, u, "up");
  assert.deepEqual(o.f, [0, 1, 0]);
  assert.deepEqual(o.u, [0, 0, 1]);
  o = turn(f, u, "down");
  assert.deepEqual(o.f, [0, -1, 0]);
  assert.deepEqual(o.u, [0, 0, -1]);
  // four left turns return to the start
  let c = { f, u };
  for (let i = 0; i < 4; i++) c = turn(c.f, c.u, "left");
  assert.deepEqual(c, { f, u });
  // after pitching up, "left" is still the head's left (world -x stays -x)
  const p = turn(f, u, "up");
  assert.deepEqual(turn(p.f, p.u, "left").f, [-1, 0, 0]);
});

test("moves forward one cell per step and keeps length", () => {
  const g = new Game(tiny(), createRng(1));
  const head = g.snake[0].slice();
  g.step();
  assert.deepEqual(g.snake[0], [head[0], head[1], head[2] - 1]);
  assert.equal(g.snake.length, 3);
});

test("relative steering changes direction at the next tick", () => {
  const g = new Game(tiny(), createRng(1));
  g.queueTurn("right");
  g.step();
  assert.deepEqual(g.f, [1, 0, 0]);
  assert.deepEqual(g.snake[0], [5, 4, 5]);
});

test("pitch is ignored in 2d levels", () => {
  const g = new Game(tiny({ mode: "2d", size: [8, 1, 8], start: { pos: [4, 0, 5], f: [0, 0, -1], u: [0, 1, 0] } }), createRng(1));
  assert.equal(g.queueTurn("up"), false);
  assert.equal(g.queueTurn("left"), true);
});

test("turn queue holds at most two commands", () => {
  const g = new Game(tiny(), createRng(1));
  assert.equal(g.queueTurn("left"), true);
  assert.equal(g.queueTurn("left"), true);
  assert.equal(g.queueTurn("left"), false);
});

test("wall collision kills the snake", () => {
  const g = new Game(tiny(), createRng(1));
  let events = [];
  for (let i = 0; i < 10 && g.alive; i++) events = g.step();
  assert.equal(g.alive, false);
  assert.equal(g.deathCause, "wall");
  assert.ok(events.some((e) => e.type === "die"));
});

test("wrap-around portals teleport instead of dying", () => {
  const g = new Game(tiny({ wrap: true, start: { pos: [4, 4, 1], f: [0, 0, -1], u: [0, 1, 0] } }), createRng(1));
  g.step();
  g.step();
  assert.equal(g.alive, true);
  assert.equal(g.snake[0][2], 7);
});

test("obstacles kill the snake", () => {
  const g = new Game(tiny({ obstacles: [[4, 4, 3]] }), createRng(1));
  g.step();
  assert.equal(g.alive, true);
  g.step();
  assert.equal(g.alive, false);
  assert.equal(g.deathCause, "obstacle");
});

test("moving obstacle follows ping-pong and can kill", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((s) => pingPong(s, 3)), [0, 1, 2, 3, 2, 1, 0]);
  const g = new Game(tiny({ movers: [{ x: 4, y: 4, z: 0, axis: "z", range: 3, every: 1 }] }), createRng(1));
  assert.deepEqual(g.moverPositions(0)[0], [4, 4, 0]);
  assert.deepEqual(g.moverPositions(2)[0], [4, 4, 2]);
});

test("eating food grows the snake, scores and respawns food", () => {
  const g = new Game(tiny(), createRng(1));
  g.food = [4, 4, 4];
  const ev = g.step();
  assert.ok(ev.some((e) => e.type === "eat"));
  assert.equal(g.snake.length, 4);
  assert.equal(g.eaten, 1);
  assert.equal(g.score, 10);
  assert.notDeepEqual(g.food, [4, 4, 4]);
});

test("score scales with level number", () => {
  const g = new Game(tiny({ id: 4 }), createRng(1));
  g.food = [4, 4, 4];
  g.step();
  assert.equal(g.score, 40);
});

test("reaching the target wins the level", () => {
  const g = new Game(tiny({ target: 1 }), createRng(1));
  g.food = [4, 4, 4];
  const ev = g.step();
  assert.equal(g.won, true);
  assert.ok(ev.some((e) => e.type === "win"));
  assert.deepEqual(g.step(), []);
});

test("self collision is detected, but following the tail is safe", () => {
  const g = new Game(tiny({ startLength: 6 }), createRng(1));
  // tight loop: right, down (pitch), left, up = 2x2 square, which is safe for length 4 but not 6
  g.queueTurn("right"); g.step();
  g.queueTurn("right"); g.step();
  g.queueTurn("right"); g.step();
  g.step();
  assert.equal(g.alive, false);
  assert.equal(g.deathCause, "self");

  const h = new Game(tiny({ startLength: 4 }), createRng(1));
  h.queueTurn("right"); h.step();
  h.queueTurn("right"); h.step();
  h.queueTurn("right"); h.step();
  h.step(); // head re-enters the cell the tail just vacated
  assert.equal(h.alive, true);
});

test("food never spawns on the snake, obstacles, or unreachable cells", () => {
  // Walled-off pocket in a 5x1x5 arena: cells (0,0,0) is enclosed.
  const lvl = tiny({
    size: [5, 1, 5], mode: "2d",
    obstacles: [[1, 0, 0], [0, 0, 1], [1, 0, 1]],
    start: { pos: [3, 0, 3], f: [0, 0, -1], u: [0, 1, 0] },
  });
  const rng = createRng(42);
  for (let i = 0; i < 200; i++) {
    const g = new Game(lvl, rng);
    const food = g.food;
    assert.ok(food, "food spawned");
    assert.notDeepEqual(food, [0, 0, 0]);
    assert.ok(!g.staticObstacles.has(food.join(",")));
    assert.ok(!g.snake.some((c) => c.join() === food.join()));
  }
});

test("foodRelative reports right/up/forward in head frame", () => {
  const g = new Game(tiny(), createRng(1));
  g.food = [6, 5, 2]; // head (4,4,5), facing -z: right = +x
  assert.deepEqual(g.foodRelative(), { right: 2, up: 1, forward: 3 });
});

test("speed ramps up with food but never below the floor", () => {
  const g = new Game(tiny({ tickMs: 300 }), createRng(1));
  assert.equal(g.tickMs(), 300);
  g.eaten = 10;
  assert.equal(g.tickMs(), 260);
  g.eaten = 1000;
  assert.equal(g.tickMs(), 90);
});

test("all built-in and generated levels are well formed and playable", () => {
  for (let n = 1; n <= STATIC_LEVELS + 6; n++) {
    const lvl = getLevel(n);
    const g = new Game(lvl, createRng(n));
    assert.equal(lvl.id, n);
    assert.ok(g.food, "level " + n + " has food");
    for (const c of g.snake) {
      assert.ok(g.inBounds(c), "level " + n + " snake inside arena");
      assert.ok(!g.staticObstacles.has(c.join(",")), "level " + n + " snake not inside obstacle");
    }
    // The first few cells ahead of the start must be clear.
    const h = g.snake[0];
    for (let i = 1; i <= 3; i++) {
      assert.ok(!g.staticObstacles.has([h[0] + g.f[0] * i, h[1] + g.f[1] * i, h[2] + g.f[2] * i].join(",")), "level " + n + " clear ahead");
    }
    if (lvl.mode === "2d") assert.equal(lvl.size[1], 1);
  }
});

test("procedural levels are deterministic", () => {
  assert.deepEqual(generateLevel(13), generateLevel(13));
  assert.notDeepEqual(generateLevel(13).obstacles, generateLevel(14).obstacles);
});

test("level bonus rewards speed, clean runs and spare lives", () => {
  const b = levelBonus({ levelNum: 2, seconds: 20, deaths: 0, lives: 3 });
  assert.equal(b.time, 200);
  assert.equal(b.clean, 200);
  assert.equal(b.lives, 150);
  assert.equal(b.total, 550);
  assert.equal(levelBonus({ levelNum: 1, seconds: 500, deaths: 2, lives: 0 }).total, 0);
});

// ---------- storage ----------

const fakeBackend = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test("scoreboard keeps the top 10, sorted, and returns the rank", () => {
  const store = createStore(fakeBackend());
  for (let i = 1; i <= 12; i++) store.addScore({ name: "P" + i, score: i * 100, level: 1 });
  const scores = store.getScores();
  assert.equal(scores.length, MAX_SCORES);
  assert.equal(scores[0].score, 1200);
  assert.equal(scores[9].score, 300);
  assert.equal(store.addScore({ name: "Mid", score: 650, level: 3 }), 7);
  assert.equal(store.addScore({ name: "Low", score: 5, level: 1 }), 0);
  assert.equal(store.qualifies(5), false);
  assert.equal(store.qualifies(100000), true);
});

test("scores persist in the backend across store instances", () => {
  const be = fakeBackend();
  createStore(be).addScore({ name: "Ann", score: 321, level: 2 });
  const again = createStore(be).getScores();
  assert.equal(again.length, 1);
  assert.equal(again[0].name, "Ann");
});

test("tampered or corrupt storage is sanitised", () => {
  const be = fakeBackend();
  be.setItem("snake3d:v1:scores", JSON.stringify([
    { name: "<img src=x onerror=alert(1)>", score: "900", level: 2, date: "nope" },
    { name: "x", score: "abc", level: 1 },
    null, 5, "str",
    { name: "Ok", score: 10, level: 1, mode: "weird" },
  ]));
  const s = createStore(be).getScores();
  assert.equal(s.length, 2);
  assert.ok(!/[<>]/.test(s[0].name));
  assert.equal(s[0].score, 900);
  assert.equal(s[1].mode, "lives");

  be.setItem("snake3d:v1:scores", "{not json");
  assert.deepEqual(createStore(be).getScores(), []);
  be.setItem("snake3d:v1:settings", JSON.stringify({ fov: 9999, camera: "evil", volume: "x" }));
  const set = createStore(be).getSettings();
  assert.equal(set.fov, 100);
  assert.equal(set.camera, DEFAULT_SETTINGS.camera);
  assert.equal(set.volume, DEFAULT_SETTINGS.volume);
});

test("works in memory when storage is unavailable or throws", () => {
  const none = createStore(null);
  assert.equal(none.persistent, false);
  none.addScore({ name: "A", score: 10, level: 1 });
  assert.equal(none.getScores().length, 1);

  const full = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); }, removeItem() {} };
  const s = createStore(full);
  assert.equal(s.persistent, true);
  s.addScore({ name: "B", score: 20, level: 1 });
  assert.equal(s.persistent, false);
  assert.equal(s.getScores().length, 1);
});

test("progress unlocks levels and tracks per-level bests", () => {
  const store = createStore(fakeBackend());
  assert.equal(store.getProgress().unlocked, 1);
  store.recordLevel(1, 120, 40);
  store.recordLevel(1, 90, 30);
  store.recordLevel(1, 150, 55);
  const p = store.getProgress();
  assert.equal(p.unlocked, 2);
  assert.deepEqual(p.best[1], { score: 150, time: 30 });
});

test("name and entry sanitising", () => {
  assert.equal(sanitizeName("   "), "Player");
  assert.equal(sanitizeName("A".repeat(40)).length, 12);
  assert.equal(sanitizeScore({ score: NaN, level: 1 }), null);
  assert.equal(sanitizeSettings(null).fov, 75);
});
