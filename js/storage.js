// Scoreboard, settings and progress persisted in the browser (localStorage).
// Everything is defensive: storage may be unavailable (private mode, disabled,
// quota exceeded) or contain tampered data. Falls back to memory in that case.

const PREFIX = "snake3d:v1:";
export const MAX_SCORES = 10;

export const DEFAULT_SETTINGS = {
  volume: 60,
  muted: false,
  fov: 75,
  camera: "first", // first | third
  minimap: true,
  invertPitch: false,
  reducedMotion: false,
  quality: "high", // low | medium | high
  mode: "lives", // lives (3 lives) | classic (1 life)
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function sanitizeName(name) {
  const cleaned = String(name ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 12);
  return cleaned || "Player";
}

export function sanitizeScore(e) {
  if (!e || typeof e !== "object") return null;
  const score = Number(e.score);
  const level = Number(e.level);
  if (!Number.isFinite(score) || !Number.isFinite(level)) return null;
  const date = typeof e.date === "string" && !Number.isNaN(Date.parse(e.date)) ? e.date : new Date(0).toISOString();
  const dur = Number(e.durationSec);
  return {
    name: sanitizeName(e.name),
    score: Math.max(0, Math.floor(score)),
    level: Math.max(1, Math.floor(level)),
    date,
    durationSec: Number.isFinite(dur) ? Math.max(0, Math.floor(dur)) : 0,
    mode: e.mode === "classic" ? "classic" : "lives",
  };
}

export function sanitizeSettings(s) {
  const d = DEFAULT_SETTINGS;
  const o = s && typeof s === "object" ? s : {};
  const num = (v, def, lo, hi) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? clamp(Number(v), lo, hi) : def);
  const oneOf = (v, list, def) => (list.includes(v) ? v : def);
  return {
    volume: num(o.volume, d.volume, 0, 100),
    muted: typeof o.muted === "boolean" ? o.muted : d.muted,
    fov: num(o.fov, d.fov, 60, 100),
    camera: oneOf(o.camera, ["first", "third"], d.camera),
    minimap: typeof o.minimap === "boolean" ? o.minimap : d.minimap,
    invertPitch: typeof o.invertPitch === "boolean" ? o.invertPitch : d.invertPitch,
    reducedMotion: typeof o.reducedMotion === "boolean" ? o.reducedMotion : d.reducedMotion,
    quality: oneOf(o.quality, ["low", "medium", "high"], d.quality),
    mode: oneOf(o.mode, ["lives", "classic"], d.mode),
  };
}

export function sanitizeProgress(p) {
  const o = p && typeof p === "object" ? p : {};
  const unlocked = Number.isFinite(Number(o.unlocked)) ? Math.max(1, Math.floor(Number(o.unlocked))) : 1;
  const best = {};
  if (o.best && typeof o.best === "object") {
    for (const [k, v] of Object.entries(o.best)) {
      const lvl = Number(k);
      if (!Number.isInteger(lvl) || lvl < 1 || !v || typeof v !== "object") continue;
      const score = Number(v.score);
      const time = Number(v.time);
      best[lvl] = {
        score: Number.isFinite(score) ? Math.max(0, Math.floor(score)) : 0,
        time: Number.isFinite(time) && time > 0 ? Math.floor(time) : null,
      };
    }
  }
  return { unlocked, best };
}

/** Returns a usable Storage-like object, or null when unavailable. */
export function detectStorage(win = globalThis) {
  try {
    const s = win.localStorage;
    if (!s) return null;
    const probe = PREFIX + "probe";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export function createStore(backend) {
  const memory = new Map();
  let persistent = !!backend;

  function read(name) {
    if (persistent) {
      try {
        const raw = backend.getItem(PREFIX + name);
        return raw == null ? null : JSON.parse(raw);
      } catch {
        return null; // corrupt JSON or access error -> treat as empty
      }
    }
    return memory.has(name) ? JSON.parse(memory.get(name)) : null;
  }

  function write(name, value) {
    const raw = JSON.stringify(value);
    memory.set(name, raw);
    if (persistent) {
      try {
        backend.setItem(PREFIX + name, raw);
      } catch {
        persistent = false; // quota exceeded / blocked: keep going in memory
      }
    }
  }

  return {
    get persistent() {
      return persistent;
    },

    getScores() {
      const raw = read("scores");
      if (!Array.isArray(raw)) return [];
      return raw.map(sanitizeScore).filter(Boolean).sort(byScore).slice(0, MAX_SCORES);
    },

    /** Adds a score; returns its 1-based rank in the table, or 0 if it did not make it. */
    addScore(entry) {
      const clean = sanitizeScore({ ...entry, date: entry.date || new Date().toISOString() });
      if (!clean) return 0;
      const list = this.getScores();
      list.push(clean);
      list.sort(byScore);
      const top = list.slice(0, MAX_SCORES);
      write("scores", top);
      const idx = top.indexOf(clean);
      return idx === -1 ? 0 : idx + 1;
    },

    qualifies(score) {
      const list = this.getScores();
      return score > 0 && (list.length < MAX_SCORES || score > list[list.length - 1].score);
    },

    clearScores() {
      write("scores", []);
    },

    getSettings() {
      return sanitizeSettings(read("settings"));
    },

    hasSettings() {
      return read("settings") !== null;
    },

    getName() {
      const n = read("name");
      return typeof n === "string" ? sanitizeName(n) : "";
    },

    setName(name) {
      write("name", sanitizeName(name));
    },

    saveSettings(s) {
      write("settings", sanitizeSettings(s));
    },

    getProgress() {
      return sanitizeProgress(read("progress"));
    },

    /** Records a completed level: unlocks the next one and updates the per-level best. */
    recordLevel(level, score, seconds) {
      const p = this.getProgress();
      p.unlocked = Math.max(p.unlocked, level + 1);
      const b = p.best[level] || { score: 0, time: null };
      b.score = Math.max(b.score, Math.floor(score));
      if (seconds > 0 && (b.time == null || seconds < b.time)) b.time = Math.floor(seconds);
      p.best[level] = b;
      write("progress", p);
      return p;
    },
  };
}

function byScore(a, b) {
  return b.score - a.score || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}
