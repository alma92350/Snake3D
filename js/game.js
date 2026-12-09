// Pure, deterministic game logic. No DOM, no WebGL: unit-testable in Node.
//
// The snake lives on an integer grid. Its orientation is an orthonormal pair of
// integer vectors: `f` (forward) and `u` (up). Steering is relative to the head:
//   yaw left/right  -> rotate f around u
//   pitch up/down   -> rotate f/u around the head's right axis

export const key = (x, y, z) => x + "," + y + "," + z;

// "+ 0" normalises -0 to 0 so vectors compare cleanly.
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1] + 0,
  a[2] * b[0] - a[0] * b[2] + 0,
  a[0] * b[1] - a[1] * b[0] + 0,
];
const neg = (a) => [0 - a[0], 0 - a[1], 0 - a[2]];
const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** Mulberry32 seeded PRNG: returns a function giving floats in [0, 1). */
export function createRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Applies a relative turn command to an orientation. Returns a new {f, u}. */
export function turn(f, u, cmd) {
  switch (cmd) {
    case "left":
      return { f: cross(u, f), u };
    case "right":
      return { f: cross(f, u), u };
    case "up":
      return { f: u, u: neg(f) };
    case "down":
      return { f: neg(u), u: f };
    default:
      return { f, u };
  }
}

/** Ping-pong offset 0..range..0 for a moving obstacle. */
export function pingPong(step, range) {
  if (range <= 0) return 0;
  const period = range * 2;
  const m = step % period;
  return m <= range ? m : period - m;
}

const AXIS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

export const SCORE = { food: 10, bonus: 30 };

/** Bonus awarded when a level is completed. */
export function levelBonus({ levelNum, seconds, deaths, lives }) {
  const time = Math.max(0, Math.round((120 - seconds) * levelNum));
  const clean = deaths === 0 ? 100 * levelNum : 0;
  const livesBonus = lives * 25 * levelNum;
  return { time, clean, lives: livesBonus, total: time + clean + livesBonus };
}

export class Game {
  /**
   * @param level  level definition (see levels.js)
   * @param rng    function returning floats in [0,1)
   */
  constructor(level, rng = Math.random) {
    this.level = level;
    this.rng = rng;
    this.size = level.size.slice();
    this.mode = level.mode;
    this.wrap = !!level.wrap;
    this.target = level.target;
    this.levelNum = level.id;

    this.staticObstacles = new Set();
    for (const o of level.obstacles || []) this.staticObstacles.add(key(o[0], o[1], o[2]));
    this.movers = (level.movers || []).map((m) => ({
      base: [m.x, m.y, m.z],
      axis: AXIS[m.axis],
      range: m.range,
      every: m.every || 2,
    }));
    // Every cell a mover can ever occupy is treated as blocked for food placement.
    this.moverPath = new Set();
    for (const m of this.movers) {
      for (let k = 0; k <= m.range; k++) {
        this.moverPath.add(key(m.base[0] + m.axis[0] * k, m.base[1] + m.axis[1] * k, m.base[2] + m.axis[2] * k));
      }
    }
    this.reset();
  }

  reset() {
    const s = this.level.start;
    this.f = s.f.slice();
    this.u = s.u.slice();
    this.prevF = this.f.slice();
    this.prevU = this.u.slice();
    this.snake = [];
    for (let i = 0; i < (this.level.startLength || 3); i++) {
      this.snake.push([s.pos[0] - this.f[0] * i, s.pos[1] - this.f[1] * i, s.pos[2] - this.f[2] * i]);
    }
    this.prevSnake = this.snake.map((c) => c.slice());
    this.grow = 0;
    this.queue = [];
    this.tick = 0;
    this.eaten = 0;
    this.score = 0;
    this.alive = true;
    this.won = false;
    this.deathCause = null;
    this.bonus = null; // {pos, ttl}
    this.prevMovers = this.moverPositions();
    this.food = null;
    this.food = this.spawnFood();
  }

  // ---------- helpers ----------

  moverPositions(tick = this.tick) {
    return this.movers.map((m) => {
      const k = pingPong(Math.floor(tick / m.every), m.range);
      return [m.base[0] + m.axis[0] * k, m.base[1] + m.axis[1] * k, m.base[2] + m.axis[2] * k];
    });
  }

  inBounds(c) {
    return c[0] >= 0 && c[1] >= 0 && c[2] >= 0 && c[0] < this.size[0] && c[1] < this.size[1] && c[2] < this.size[2];
  }

  isStaticBlocked(c) {
    return this.staticObstacles.has(key(c[0], c[1], c[2]));
  }

  /** Cells reachable from the head, ignoring the body (BFS). */
  reachable() {
    const [sx, sy, sz] = this.size;
    const seen = new Set();
    const head = this.snake[0];
    const stack = [head];
    seen.add(key(head[0], head[1], head[2]));
    const dirs = this.mode === "2d"
      ? [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
      : [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    while (stack.length) {
      const c = stack.pop();
      for (const d of dirs) {
        let nx = c[0] + d[0], ny = c[1] + d[1], nz = c[2] + d[2];
        if (this.wrap) {
          nx = (nx + sx) % sx; ny = (ny + sy) % sy; nz = (nz + sz) % sz;
        } else if (nx < 0 || ny < 0 || nz < 0 || nx >= sx || ny >= sy || nz >= sz) continue;
        const k = key(nx, ny, nz);
        if (seen.has(k) || this.staticObstacles.has(k) || this.moverPath.has(k)) continue;
        seen.add(k);
        stack.push([nx, ny, nz]);
      }
    }
    return seen;
  }

  /** A random free, reachable cell not occupied by snake / food / bonus. */
  randomFreeCell() {
    const reach = this.reachable();
    const occupied = new Set(this.snake.map((c) => key(c[0], c[1], c[2])));
    if (this.food) occupied.add(key(this.food[0], this.food[1], this.food[2]));
    if (this.bonus) occupied.add(key(this.bonus.pos[0], this.bonus.pos[1], this.bonus.pos[2]));
    // Keep food off the snake's immediate path so it is never unfair on spawn.
    const head = this.snake[0];
    const candidates = [];
    for (const k of reach) {
      if (occupied.has(k)) continue;
      const [x, y, z] = k.split(",").map(Number);
      const d = Math.abs(x - head[0]) + Math.abs(y - head[1]) + Math.abs(z - head[2]);
      if (d < 3) continue;
      candidates.push([x, y, z]);
    }
    if (!candidates.length) return null;
    return candidates[Math.floor(this.rng() * candidates.length)];
  }

  spawnFood() {
    return this.randomFreeCell();
  }

  /** Current tick duration in ms (speeds up as food is eaten). */
  tickMs() {
    return Math.max(this.level.minTickMs || 90, this.level.tickMs - this.eaten * (this.level.ramp ?? 4));
  }

  // ---------- input ----------

  /** Queue a relative turn command: left | right | up | down. */
  queueTurn(cmd) {
    if ((cmd === "up" || cmd === "down") && this.mode === "2d") return false;
    if (!["left", "right", "up", "down"].includes(cmd)) return false;
    if (this.queue.length >= 2) return false;
    this.queue.push(cmd);
    return true;
  }

  // ---------- simulation ----------

  /** Advances one tick. Returns a list of events: eat, bonus, die, win, turn. */
  step() {
    const events = [];
    if (!this.alive || this.won) return events;

    this.prevSnake = this.snake.map((c) => c.slice());
    this.prevF = this.f.slice();
    this.prevU = this.u.slice();
    this.prevMovers = this.moverPositions();

    const cmd = this.queue.shift();
    if (cmd) {
      const o = turn(this.f, this.u, cmd);
      this.f = o.f;
      this.u = o.u;
      events.push({ type: "turn", cmd });
    }

    this.tick++;
    let nh = [this.snake[0][0] + this.f[0], this.snake[0][1] + this.f[1], this.snake[0][2] + this.f[2]];

    if (!this.inBounds(nh)) {
      if (this.wrap) {
        nh = [(nh[0] + this.size[0]) % this.size[0], (nh[1] + this.size[1]) % this.size[1], (nh[2] + this.size[2]) % this.size[2]];
      } else {
        return this.die("wall", events);
      }
    }

    if (this.isStaticBlocked(nh)) return this.die("obstacle", events);
    if (this.moverPositions().some((p) => eq(p, nh))) return this.die("obstacle", events);

    const ate = this.food && eq(nh, this.food);
    const ateBonus = this.bonus && eq(nh, this.bonus.pos);
    const growing = ate || ateBonus || this.grow > 0;

    // The tail cell is vacated this tick unless we are growing.
    const body = growing ? this.snake : this.snake.slice(0, -1);
    if (body.some((c) => eq(c, nh))) return this.die("self", events);

    this.snake.unshift(nh);
    if (!growing) this.snake.pop();
    else if (this.grow > 0 && !ate && !ateBonus) this.grow--;

    if (this.bonus) {
      this.bonus.ttl--;
      if (this.bonus.ttl <= 0 && !ateBonus) {
        events.push({ type: "bonus-expired" });
        this.bonus = null;
      }
    }

    if (ateBonus) {
      this.score += SCORE.bonus * this.levelNum;
      this.bonus = null;
      events.push({ type: "bonus", pos: nh });
    }

    if (ate) {
      this.eaten++;
      this.score += SCORE.food * this.levelNum;
      events.push({ type: "eat", pos: nh });
      if (this.eaten >= this.target) {
        this.won = true;
        this.food = null;
        events.push({ type: "win" });
        return events;
      }
      this.food = this.spawnFood();
      if (!this.bonus && this.level.bonusFood !== false && this.eaten % 4 === 0) {
        const p = this.randomFreeCell();
        if (p) this.bonus = { pos: p, ttl: 70 };
      }
    }
    return events;
  }

  die(cause, events) {
    this.alive = false;
    this.deathCause = cause;
    events.push({ type: "die", cause });
    return events;
  }

  /** Food position expressed in the head's frame: right / up / forward distances. */
  foodRelative() {
    if (!this.food) return null;
    const h = this.snake[0];
    const d = [this.food[0] - h[0], this.food[1] - h[1], this.food[2] - h[2]];
    const r = cross(this.f, this.u);
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return { right: dot(d, r), up: dot(d, this.u), forward: dot(d, this.f) };
  }
}
