// Bootstrap and game state machine: menu -> ready -> playing -> (dying|complete) -> ...

import { Game, createRng, levelBonus } from "./game.js";
import { getLevel, ENDLESS_START } from "./levels.js";
import { createStore, detectStorage, DEFAULT_SETTINGS } from "./storage.js";
import { Renderer } from "./render.js";
import { Input } from "./input.js";
import { Sound } from "./audio.js";
import * as ui from "./ui.js";

const $ = (id) => document.getElementById(id);

const store = createStore(detectStorage());
let settings = store.getSettings();
if (!store.hasSettings() && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  settings.reducedMotion = true;
}
const getSettings = () => settings;
const sound = new Sound(getSettings);

let renderer;
try {
  renderer = new Renderer($("gl"), getSettings);
} catch (err) {
  console.error(err);
  $("screen-menu").hidden = true;
  $("nogl").hidden = false;
  throw err;
}

let state = "menu"; // menu | ready | playing | paused | transition | over
let resumeState = "playing";
let game = null;
let run = null;
let acc = 0;
let lastAlpha = 1;
let readyLeft = 0;
let transition = null; // {ms, fn}
let lastReadyNum = 0;

const demo = new Game(getLevel(6), createRng(1));

// ---------- settings ----------

function applySettings() {
  document.body.classList.toggle("reduced", settings.reducedMotion);
  renderer.resize();
}

function saveSettings() {
  store.saveSettings(settings);
  checkStorage();
  applySettings();
}

function checkStorage() {
  $("storage-notice").hidden = store.persistent;
  ui.banner(store.persistent ? "" : "Browser storage unavailable — progress won't be saved.");
}

function bindSettings() {
  const map = [
    ["s-volume", "volume", "range"], ["s-muted", "muted", "check"], ["s-fov", "fov", "range"],
    ["s-camera", "camera", "select"], ["s-minimap", "minimap", "check"], ["s-invert", "invertPitch", "check"],
    ["s-reduced", "reducedMotion", "check"], ["s-quality", "quality", "select"], ["s-mode", "mode", "select"],
  ];
  for (const [id, k, kind] of map) {
    const el = $(id);
    if (kind === "check") el.checked = !!settings[k];
    else el.value = String(settings[k]);
    el.addEventListener("input", () => {
      settings = { ...settings, [k]: kind === "check" ? el.checked : kind === "range" ? Number(el.value) : el.value };
      saveSettings();
    });
  }
}

function syncSettingsForm() {
  $("s-volume").value = settings.volume;
  $("s-muted").checked = settings.muted;
  $("s-fov").value = settings.fov;
  $("s-camera").value = settings.camera;
  $("s-minimap").checked = settings.minimap;
  $("s-invert").checked = settings.invertPitch;
  $("s-reduced").checked = settings.reducedMotion;
  $("s-quality").value = settings.quality;
  $("s-mode").value = settings.mode;
}

// ---------- flow ----------

function goMenu() {
  state = "menu";
  game = null;
  transition = null;
  toastOff();
  ui.showHud(false);
  ui.showScreen("menu");
  renderer.setLevel(demo);
}

function toastOff() {
  ui.toast("");
}

function startRun(levelNum) {
  sound.unlock();
  const maxLives = settings.mode === "classic" ? 1 : 3;
  run = { score: 0, lives: maxLives, maxLives, deaths: 0, levelTime: 0, totalTime: 0, levelNum, reached: levelNum, mode: settings.mode };
  loadLevel(levelNum);
}

function loadLevel(n) {
  run.levelNum = n;
  run.reached = Math.max(run.reached, n);
  run.deaths = 0;
  run.levelTime = 0;
  game = new Game(getLevel(n), createRng((Math.random() * 2 ** 32) >>> 0));
  renderer.setLevel(game);
  ui.hideScreens();
  ui.showHud(true);
  ui.showTouchControls(isTouch(), game.mode === "2d");
  beginReady();
  ui.toast("Level " + n + " — " + game.level.name, 1400);
}

function beginReady() {
  state = "ready";
  readyLeft = 2100;
  lastReadyNum = 0;
  acc = 0;
  lastAlpha = 1;
  refreshHud();
}

function refreshHud() {
  ui.updateHud(game, run, settings);
  ui.drawMinimap(game);
}

function isTouch() {
  return "ontouchstart" in window || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
}

function setTransition(ms, fn) {
  state = "transition";
  transition = { ms, fn };
}

function onDie(ev) {
  sound.play("die");
  ui.flashDeath();
  renderer.kick(1);
  renderer.burst(game.snake[0], 0xff4455);
  run.score += game.score;
  game.score = 0;
  run.lives--;
  run.deaths++;
  const msg = { wall: "Crashed into the wall", obstacle: "Hit an obstacle", self: "Bit your own tail" }[ev.cause] || "Crashed";
  ui.toast(msg);
  refreshHud();
  setTransition(1300, () => {
    ui.toast("");
    if (run.lives <= 0) gameOver();
    else {
      game.reset();
      beginReady();
    }
  });
}

function onWin() {
  sound.play("win");
  const bonus = levelBonus({ levelNum: game.levelNum, seconds: run.levelTime, deaths: run.deaths, lives: run.lives });
  const earned = game.score + bonus.total;
  run.score += earned;
  game.score = 0;
  store.recordLevel(game.levelNum, earned, run.levelTime);
  checkStorage();
  ui.toast("Level complete!");
  refreshHud();
  setTransition(900, () => {
    ui.toast("");
    ui.renderSummary([
      ["Food", earned - bonus.total],
      ["Time (" + Math.round(run.levelTime) + "s)", "+" + bonus.time],
      ["No deaths", "+" + bonus.clean],
      ["Lives left", "+" + bonus.lives],
      ["Run score", run.score],
    ]);
    ui.showTouchControls(false);
    ui.showScreen("complete");
    state = "complete";
  });
}

function gameOver() {
  state = "over";
  run.totalTime += run.levelTime;
  ui.showTouchControls(false);
  $("over-score").textContent = String(run.score);
  $("over-detail").textContent = "Reached level " + run.reached + (run.mode === "classic" ? " · Classic mode" : "");
  $("over-form").hidden = run.score <= 0;
  $("over-name").value = store.getName();
  ui.showScreen("over");
}

function handleEvents(events) {
  for (const ev of events) {
    switch (ev.type) {
      case "turn": sound.play("turn"); break;
      case "eat": sound.play("eat"); renderer.burst(ev.pos, 0xff3d6e); break;
      case "bonus": sound.play("bonus"); renderer.burst(ev.pos, 0xffd23d); ui.toast("BONUS!", 700); break;
      case "die": onDie(ev); break;
      case "win": onWin(); break;
      default:
    }
  }
}

function pause() {
  if (state === "ready" || state === "playing") {
    resumeState = state;
    state = "paused";
    ui.showScreen("pause");
  } else if (state === "paused") {
    resume();
  }
}

function resume() {
  ui.hideScreens();
  state = resumeState;
}

// ---------- input ----------

const input = new Input($("gl"), {
  isPlaying: () => state === "ready" || state === "playing",
  isPaused: () => state === "paused",
  onTurn: (cmd) => game && game.queueTurn(cmd),
  onPause: pause,
  onToggleCamera: () => {
    settings = { ...settings, camera: settings.camera === "first" ? "third" : "first" };
    saveSettings();
    syncSettingsForm();
  },
  onToggleMinimap: () => {
    settings = { ...settings, minimap: !settings.minimap };
    saveSettings();
    syncSettingsForm();
    refreshHud();
  },
}, getSettings);

// ---------- UI wiring ----------

function openScores(highlight = 0) {
  ui.renderScores(store.getScores(), highlight);
  ui.showScreen("scores");
}

function wireUi() {
  $("m-play").addEventListener("click", () => startRun(1));
  $("m-levels").addEventListener("click", () => {
    ui.renderLevelGrid(store.getProgress(), (n) => startRun(n));
    ui.showScreen("levels");
  });
  $("m-scores").addEventListener("click", () => openScores());
  $("m-settings").addEventListener("click", () => { syncSettingsForm(); ui.showScreen("settings"); });
  $("m-help").addEventListener("click", () => ui.showScreen("help"));
  document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => { sound.unlock(); ui.showScreen("menu"); }));
  $("scores-reset").addEventListener("click", () => {
    if (window.confirm("Erase all saved scores in this browser?")) {
      store.clearScores();
      openScores();
    }
  });

  $("btn-pause").addEventListener("click", pause);
  $("p-resume").addEventListener("click", resume);
  $("p-restart").addEventListener("click", () => {
    ui.hideScreens();
    run.score += game.score;
    game.score = 0;
    game.reset();
    beginReady();
  });
  $("p-quit").addEventListener("click", goMenu);

  $("c-next").addEventListener("click", () => loadLevel(game.levelNum + 1));
  $("c-menu").addEventListener("click", goMenu);

  $("over-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("over-name").value;
    store.setName(name);
    const rank = store.addScore({
      name, score: run.score, level: run.reached, durationSec: Math.round(run.totalTime), mode: run.mode,
    });
    checkStorage();
    goMenu();
    openScores(rank);
  });
  $("o-retry").addEventListener("click", () => startRun(1));
  $("o-menu").addEventListener("click", goMenu);

  document.querySelectorAll("#touch button").forEach((b) => {
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      input.emit(b.dataset.cmd);
    });
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Escape" && state === "menu") ui.showScreen("menu");
  });
  window.addEventListener("pointerdown", () => sound.unlock(), { once: false });
  window.addEventListener("keydown", () => sound.unlock());
  document.addEventListener("visibilitychange", () => { if (document.hidden && (state === "playing" || state === "ready")) pause(); });
  window.addEventListener("blur", () => { if (state === "playing" || state === "ready") pause(); });
}

// ---------- main loop ----------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  input.pollGamepad();

  if (state === "ready") {
    readyLeft -= dt * 1000;
    const num = Math.ceil(readyLeft / 700);
    if (num !== lastReadyNum && readyLeft > 0) {
      lastReadyNum = num;
      ui.toast(String(Math.min(3, num)));
    }
    if (readyLeft <= 0) {
      ui.toast("GO!", 500);
      state = "playing";
      acc = 0;
    }
  } else if (state === "playing") {
    run.levelTime += dt;
    acc += dt * 1000;
    let guard = 0;
    while (state === "playing" && acc >= game.tickMs() && guard++ < 5) {
      acc -= game.tickMs();
      handleEvents(game.step());
      refreshHud();
    }
    lastAlpha = Math.min(1, acc / game.tickMs());
  } else if (state === "transition" && transition) {
    transition.ms -= dt * 1000;
    if (transition.ms <= 0) {
      const fn = transition.fn;
      transition = null;
      fn();
    }
  }

  if (game && state !== "menu") {
    renderer.render(game, state === "playing" ? lastAlpha : state === "paused" ? lastAlpha : 1, dt);
  } else {
    renderer.renderIdle(dt);
  }
  requestAnimationFrame(frame);
}

// ---------- start ----------

bindSettings();
wireUi();
applySettings();
checkStorage();
goMenu();
requestAnimationFrame(frame);

// Small hook for automated tests / debugging.
window.__snake = {
  get state() { return state; },
  get game() { return game; },
  get run() { return run; },
  startRun,
  store,
  DEFAULT_SETTINGS,
};
