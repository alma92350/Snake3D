// Level definitions are plain data: adding a level needs no engine change.
//
// {
//   id, name, size:[x,y,z], mode:'2d'|'3d', tickMs, target, wrap?,
//   obstacles:[[x,y,z],...], movers:[{x,y,z,axis,range,every}],
//   start:{pos,f,u}
// }
// Coordinates are integer grid cells. In '2d' levels size[1] is 1 (flat arena).

import { createRng } from "./game.js";

export const STATIC_LEVELS = 10;
export const ENDLESS_START = STATIC_LEVELS + 1;

function startFor(size) {
  return {
    pos: [Math.floor(size[0] / 2), Math.floor(size[1] / 2), size[2] - 4],
    f: [0, 0, -1],
    u: [0, 1, 0],
  };
}

function flat(n) {
  return [n, 1, n];
}

function cube(x, y, z, w = 2, h = 2, d = 2) {
  const out = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) for (let k = 0; k < d; k++) out.push([x + i, y + j, z + k]);
  return out;
}

function column(x, z, size) {
  const out = [];
  for (let y = 0; y < size[1]; y++) out.push([x, y, z]);
  return out;
}

/** A horizontal plate at height y with a rectangular hole. */
function plate(y, size, hole) {
  const out = [];
  for (let x = 0; x < size[0]; x++) {
    for (let z = 0; z < size[2]; z++) {
      const inHole = x >= hole.x0 && x <= hole.x1 && z >= hole.z0 && z <= hole.z1;
      if (!inHole) out.push([x, y, z]);
    }
  }
  return out;
}

function row(z, xs, y = 0) {
  return xs.map((x) => [x, y, z]);
}

function range(a, b) {
  const out = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

const L = (def) => {
  const size = def.size;
  return { startLength: 3, bonusFood: true, ramp: 4, minTickMs: 90, wrap: false, obstacles: [], movers: [], start: startFor(size), ...def };
};

const S16 = [16, 16, 16];
const S20 = [20, 20, 20];

const levels = [
  L({ id: 1, name: "First Steps", size: flat(12), mode: "2d", tickMs: 380, target: 8 }),
  L({ id: 2, name: "Warm Up", size: flat(12), mode: "2d", tickMs: 340, target: 10 }),
  L({
    id: 3, name: "Pillars", size: flat(16), mode: "2d", tickMs: 320, target: 12,
    obstacles: [[4, 0, 4], [11, 0, 4], [4, 0, 11], [11, 0, 11], [7, 0, 7], [9, 0, 9]],
  }),
  L({
    id: 4, name: "The Gate", size: flat(16), mode: "2d", tickMs: 290, target: 14,
    obstacles: [...row(7, [...range(2, 6), ...range(9, 13)]), ...row(3, range(5, 10)), ...row(12, [2, 3, 12, 13])],
  }),
  L({ id: 5, name: "Take Off", size: S16, mode: "3d", tickMs: 330, target: 12 }),
  L({
    id: 6, name: "Floating Blocks", size: S16, mode: "3d", tickMs: 300, target: 14,
    obstacles: [...cube(3, 3, 3), ...cube(11, 11, 5), ...cube(3, 11, 10), ...cube(11, 3, 10), ...cube(7, 6, 6, 2, 2, 2)],
  }),
  L({
    id: 7, name: "Skyscrapers", size: S20, mode: "3d", tickMs: 270, target: 16,
    obstacles: [
      ...column(4, 4, S20), ...column(15, 4, S20), ...column(4, 15, S20), ...column(15, 15, S20),
      ...column(9, 9, S20), ...cube(12, 8, 8, 3, 3, 3),
    ],
  }),
  L({
    id: 8, name: "Layers", size: S20, mode: "3d", tickMs: 250, target: 16,
    obstacles: [
      ...plate(6, S20, { x0: 3, x1: 7, z0: 3, z1: 7 }),
      ...plate(14, S20, { x0: 12, x1: 16, z0: 12, z1: 16 }),
    ],
  }),
  L({
    id: 9, name: "Portals", size: S20, mode: "3d", tickMs: 230, target: 18, wrap: true,
    obstacles: [...cube(4, 4, 4, 3, 3, 3), ...cube(13, 13, 6, 3, 3, 3), ...cube(5, 13, 12, 3, 3, 3)],
    movers: [
      { x: 2, y: 10, z: 6, axis: "x", range: 12, every: 2 },
      { x: 14, y: 3, z: 14, axis: "y", range: 12, every: 2 },
      { x: 10, y: 15, z: 2, axis: "z", range: 10, every: 2 },
    ],
  }),
  L({
    id: 10, name: "Gauntlet", size: S20, mode: "3d", tickMs: 210, target: 20, wrap: true,
    obstacles: [...cube(4, 4, 4, 3, 3, 3), ...cube(13, 13, 6, 3, 3, 3), ...cube(5, 13, 12, 3, 3, 3), ...cube(13, 4, 13, 3, 3, 3)],
    movers: [
      { x: 2, y: 10, z: 6, axis: "x", range: 14, every: 1 },
      { x: 14, y: 3, z: 14, axis: "y", range: 14, every: 2 },
      { x: 10, y: 15, z: 2, axis: "z", range: 12, every: 2 },
      { x: 6, y: 6, z: 9, axis: "x", range: 10, every: 2 },
      { x: 16, y: 8, z: 3, axis: "z", range: 10, every: 1 },
    ],
  }),
];

/** Procedurally generated, seeded level for n >= 11 (endless mode). */
export function generateLevel(n) {
  const rng = createRng(n * 7919 + 17);
  const k = n - STATIC_LEVELS;
  const side = k > 6 ? 24 : 20;
  const size = [side, side, side];
  const start = startFor(size);
  const cx = start.pos[0], cy = start.pos[1];
  const wrap = n % 2 === 1;
  const density = Math.min(0.045, 0.012 + k * 0.003);
  const obstacles = new Set();
  const total = side * side * side;
  const want = Math.floor(total * density);
  let guard = 0;
  while (obstacles.size < want && guard++ < want * 20) {
    const x = Math.floor(rng() * side), y = Math.floor(rng() * side), z = Math.floor(rng() * side);
    if (Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1) continue; // keep the start corridor clear
    obstacles.add(x + "," + y + "," + z);
  }
  const movers = [];
  const moverCount = Math.min(8, k + 1);
  const axes = ["x", "y", "z"];
  for (let i = 0; i < moverCount; i++) {
    const axis = axes[Math.floor(rng() * 3)];
    const rangeLen = 6 + Math.floor(rng() * 8);
    const m = { x: Math.floor(rng() * (side - 1)), y: Math.floor(rng() * (side - 1)), z: Math.floor(rng() * (side - 1)), axis, range: rangeLen, every: rng() < 0.5 ? 1 : 2 };
    m[axis] = Math.floor(rng() * (side - rangeLen - 1));
    // Skip movers whose path crosses the start corridor.
    let crosses = false;
    for (let s = 0; s <= m.range; s++) {
      const p = { x: m.x, y: m.y, z: m.z };
      p[axis] += s;
      if (Math.abs(p.x - cx) <= 1 && Math.abs(p.y - cy) <= 1) crosses = true;
    }
    if (!crosses) movers.push(m);
  }
  return L({
    id: n,
    name: "Endless " + k,
    size,
    mode: "3d",
    wrap,
    tickMs: Math.max(110, 200 - k * 6),
    target: 20,
    obstacles: [...obstacles].map((s) => s.split(",").map(Number)),
    movers,
  });
}

/** Returns the level definition for a 1-based level number. */
export function getLevel(n) {
  if (n >= 1 && n <= levels.length) return levels[n - 1];
  return generateLevel(Math.max(ENDLESS_START, n));
}
