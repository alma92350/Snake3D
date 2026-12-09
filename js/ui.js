// DOM helpers: screens, HUD, scoreboard table, level select and minimap.
// All dynamic text goes through textContent (never innerHTML).

import { STATIC_LEVELS, ENDLESS_START, getLevel } from "./levels.js";

const $ = (id) => document.getElementById(id);

const SCREENS = ["menu", "levels", "scores", "settings", "help", "pause", "complete", "over"];

export function showScreen(name) {
  for (const s of SCREENS) $("screen-" + s).hidden = s !== name;
  if (name) {
    const first = $("screen-" + name).querySelector("button, input");
    if (first) first.focus({ preventScroll: true });
  }
}

export function hideScreens() {
  for (const s of SCREENS) $("screen-" + s).hidden = true;
}

export function showHud(on) {
  $("hud").hidden = !on;
}

export function toast(text, ms = 0) {
  const t = $("toast");
  clearTimeout(toast.timer);
  t.textContent = text;
  t.classList.toggle("show", !!text);
  if (text && ms) toast.timer = setTimeout(() => t.classList.remove("show"), ms);
}

export function flashDeath() {
  const f = $("flash");
  f.classList.add("on");
  requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove("on")));
}

export function banner(text) {
  const b = $("banner");
  b.textContent = text || "";
  b.hidden = !text;
}

export function updateHud(game, run, settings) {
  $("hud-score").textContent = String(run.score + game.score);
  $("hud-level").textContent = "Level " + game.levelNum + " · " + game.level.name;
  $("hud-food").textContent = game.eaten + "/" + game.target;
  setLives(Math.max(0, run.lives), run.maxLives);
  $("minimap").hidden = !settings.minimap;
  const rel = game.foodRelative();
  const g = $("hud-guide");
  if (!rel) {
    g.textContent = "";
    return;
  }
  const parts = [];
  if (rel.right) parts.push((rel.right > 0 ? "▶ " : "◀ ") + Math.abs(rel.right));
  if (game.mode !== "2d" && rel.up) parts.push((rel.up > 0 ? "▲ " : "▼ ") + Math.abs(rel.up));
  parts.push(rel.forward >= 0 ? "ahead " + rel.forward : "behind " + Math.abs(rel.forward));
  g.textContent = "Food: " + parts.join(" · ");
}

export function setLives(n, max) {
  $("hud-lives").textContent = "♥".repeat(n) + "♡".repeat(Math.max(0, max - n));
}

export function showTouchControls(on, flat) {
  const t = $("touch");
  t.hidden = !on;
  t.classList.toggle("flat", !!flat);
}

// ---------- minimap ----------

export function drawMinimap(game) {
  const cv = $("minimap");
  if (cv.hidden) return;
  const ctx = cv.getContext("2d");
  const [sx, sy, sz] = game.size;
  const is2d = game.mode === "2d";
  ctx.clearRect(0, 0, cv.width, cv.height);
  const paneSize = cv.height - 8;
  const draw = (ox, projA, projB, dimA, dimB, flipB, title) => {
    const cell = Math.floor(paneSize / Math.max(dimA, dimB));
    const w = cell * dimA, h = cell * dimB;
    const px = ox + Math.floor((paneSize - w) / 2) + 4, py = 4 + Math.floor((paneSize - h) / 2);
    ctx.fillStyle = "rgba(20,40,70,.55)";
    ctx.fillRect(px, py, w, h);
    const at = (c, col, inset = 0) => {
      const a = projA(c), b = flipB ? dimB - 1 - projB(c) : projB(c);
      ctx.fillStyle = col;
      ctx.fillRect(px + a * cell + inset, py + b * cell + inset, Math.max(1, cell - inset * 2), Math.max(1, cell - inset * 2));
    };
    ctx.globalAlpha = 0.55;
    for (const k of game.staticObstacles) at(k.split(",").map(Number), "#ff7a2f");
    ctx.globalAlpha = 1;
    for (const m of game.moverPositions()) at(m, "#ff2f5a");
    for (let i = game.snake.length - 1; i >= 1; i--) at(game.snake[i], "#3fbf4f");
    if (game.bonus) at(game.bonus.pos, "#ffd23d");
    if (game.food) at(game.food, "#ff3d6e", -1);
    at(game.snake[0], "#ffffff", 0);
    ctx.fillStyle = "#8fa3c7";
    ctx.font = "9px sans-serif";
    ctx.fillText(title, px + 2, py + h - 2);
  };
  if (is2d) {
    draw(0, (c) => c[0], (c) => c[2], sx, sz, false, "top");
  } else {
    draw(0, (c) => c[0], (c) => c[2], sx, sz, false, "top");
    draw(cv.width / 2, (c) => c[0], (c) => c[1], sx, sy, true, "side");
  }
}

// ---------- scoreboard / levels ----------

export function renderScores(scores, highlightRank = 0) {
  const body = $("score-table").tBodies[0];
  body.textContent = "";
  if (!scores.length) {
    const tr = body.insertRow();
    const td = tr.insertCell();
    td.colSpan = 5;
    td.textContent = "No scores yet. Go set one!";
    return;
  }
  scores.forEach((s, i) => {
    const tr = body.insertRow();
    if (highlightRank === i + 1) tr.className = "new";
    tr.insertCell().textContent = String(i + 1);
    tr.insertCell().textContent = s.name + (s.mode === "classic" ? " ★" : "");
    tr.insertCell().textContent = String(s.score);
    tr.insertCell().textContent = String(s.level);
    tr.insertCell().textContent = new Date(s.date).toLocaleDateString();
  });
}

export function renderLevelGrid(progress, onPick) {
  const grid = $("level-grid");
  grid.textContent = "";
  const add = (n, label) => {
    const b = document.createElement("button");
    const unlocked = n <= progress.unlocked;
    b.disabled = !unlocked;
    const t = document.createElement("span");
    t.textContent = label;
    const s = document.createElement("small");
    const best = progress.best[n];
    s.textContent = !unlocked ? "🔒 locked" : best ? "best " + best.score : getLevel(n).name;
    b.append(t, s);
    if (n === ENDLESS_START) b.className = "endless";
    b.addEventListener("click", () => onPick(n));
    grid.append(b);
  };
  for (let n = 1; n <= STATIC_LEVELS; n++) add(n, String(n));
  add(ENDLESS_START, "Endless (11+)");
}

export function renderSummary(rows) {
  const t = $("complete-summary");
  t.textContent = "";
  for (const [label, value] of rows) {
    const tr = t.insertRow();
    tr.insertCell().textContent = label;
    tr.insertCell().textContent = String(value);
  }
}
