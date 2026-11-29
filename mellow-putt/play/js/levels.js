// Deterministic hole generator. Every hole is built from a fixed seed, so the
// same 216 holes ship on every platform and every device. Difficulty rises
// hole by hole and world by world; each world mixes in its own signature hazards.
import { WORLDS, HOLES_PER_WORLD } from './worlds.js';

export const CELL = 150;
export const COLS = 5, ROWS = 8;
export const BALL_R = 9, CUP_R = 14;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const key = (x, y) => y * COLS + x;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function findPath(R, len) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const sx = Math.floor(R() * COLS);
    const path = [[sx, ROWS - 1]];
    const used = new Set([key(sx, ROWS - 1)]);
    let tries = 0;
    const dfs = () => {
      if (path.length === len) return true;
      if (++tries > 3000) return false;
      const [x, y] = path[path.length - 1];
      const opts = DIRS.map(d => [x + d[0], y + d[1], d]).filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && !used.has(key(nx, ny)));
      // weight: prefer going up, then sideways; avoid going down
      opts.sort((a, b) => w(b) - w(a));
      function w(o) { const d = o[2]; return (d[1] === -1 ? 1.2 : d[1] === 1 ? 0.15 : 0.8) * (0.4 + R()); }
      for (const [nx, ny] of opts) {
        path.push([nx, ny]); used.add(key(nx, ny));
        if (dfs()) return true;
        path.pop(); used.delete(key(nx, ny));
      }
      return false;
    };
    if (dfs()) {
      const [ex, ey] = path[path.length - 1];
      if (Math.abs(ex - sx) + Math.abs(ey - (ROWS - 1)) >= Math.min(3, len - 1)) return path;
    }
  }
  return [[2, 7], [2, 6], [2, 5], [2, 4]];
}

function pickFeature(R, feats, budget) {
  const entries = Object.entries(feats).filter(([k]) => k !== 'water');
  let total = 0; for (const [, v] of entries) total += v;
  if (R() > budget || total === 0) return null;
  let r = R() * total;
  for (const [k, v] of entries) { r -= v; if (r <= 0) return k; }
  return entries[0][0];
}

export function buildHole(wi, hi) {
  const world = WORLDS[wi];
  const R = rng(1000 + wi * 977 + hi * 131);
  const prog = (wi * HOLES_PER_WORLD + hi) / (WORLDS.length * HOLES_PER_WORLD - 1); // 0..1 overall
  const local = hi / (HOLES_PER_WORLD - 1);                                       // 0..1 in world
  const len = Math.max(3, Math.min(14, Math.round(3 + local * 5 + prog * 6 + R() * 1.5)));
  const path = findPath(R, len);
  const idxOf = new Map(path.map((p, i) => [key(p[0], p[1]), i]));
  const set = new Map(path.map((p, i) => [key(p[0], p[1]), { x: p[0], y: p[1], path: i }]));

  // extra "room" cells next to the route: open space, ponds and bunkers live here
  const nExtra = Math.floor(R() * 2.2 + (world.features.water ? 1 : 0) + local * 1.2);
  for (let i = 0, guard = 0; i < nExtra && guard < 60; guard++) {
    const p = path[1 + Math.floor(R() * Math.max(1, path.length - 2))];
    const d = DIRS[Math.floor(R() * 4)];
    const nx = p[0] + d[0], ny = p[1] + d[1];
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || set.has(key(nx, ny))) continue;
    set.set(key(nx, ny), { x: nx, y: ny, path: -1 }); i++;
  }

  // walls: outline of the cell union + separators between non-consecutive route cells
  const raw = [];
  for (const c of set.values()) {
    const x0 = c.x * CELL, y0 = c.y * CELL, x1 = x0 + CELL, y1 = y0 + CELL;
    const sides = [[0, -1, x0, y0, x1, y0], [1, 0, x1, y0, x1, y1], [0, 1, x0, y1, x1, y1], [-1, 0, x0, y0, x0, y1]];
    for (const [dx, dy, ax, ay, bx, by] of sides) {
      const n = set.get(key(c.x + dx, c.y + dy));
      const inside = c.x + dx >= 0 && c.y + dy >= 0 && c.x + dx < COLS && c.y + dy < ROWS;
      if (!n || !inside) { raw.push([ax, ay, bx, by]); continue; }
      if (c.path >= 0 && n.path >= 0 && Math.abs(c.path - n.path) !== 1 && key(c.x, c.y) < key(n.x, n.y)) raw.push([ax, ay, bx, by]);
    }
  }
  const walls = mergeSegments(raw).map(([ax, ay, bx, by]) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } }));

  const zones = [], bumpers = [], blocks = [], spinners = [], movers = [];
  const ctr = (c) => ({ x: c[0] * CELL + CELL / 2, y: c[1] * CELL + CELL / 2 });
  const budget = 0.25 + prog * 0.45 + local * 0.25;

  for (let i = 1; i < path.length - 1; i++) {
    const c = path[i], prev = path[i - 1], next = path[i + 1];
    const straight = prev[0] === next[0] || prev[1] === next[1];
    const dirIn = [c[0] - prev[0], c[1] - prev[1]], dirOut = [next[0] - c[0], next[1] - c[1]];
    const m = ctr(c), x0 = c[0] * CELL, y0 = c[1] * CELL;
    const f = pickFeature(R, world.features, budget);
    if (!f) continue;
    if (f === 'slope') {
      const along = R() < 0.5 ? dirOut : [-dirOut[0], -dirOut[1]];
      const side = R() < 0.5 ? [dirOut[1], -dirOut[0]] : [-dirOut[1], dirOut[0]];
      const d = R() < 0.55 ? side : along;
      zones.push({ type: 'slope', shape: 'rect', x: x0, y: y0, w: CELL, h: CELL, dx: d[0], dy: d[1], force: 110 + prog * 120 });
    } else if (f === 'ice') {
      zones.push({ type: 'ice', shape: 'rect', x: x0, y: y0, w: CELL, h: CELL });
    } else if (f === 'sand') {
      const ox = (R() - 0.5) * CELL * 0.35, oy = (R() - 0.5) * CELL * 0.35;
      zones.push({ type: 'sand', shape: 'circle', x: m.x + ox, y: m.y + oy, r: CELL * (0.22 + R() * 0.1) });
    } else if (f === 'boost') {
      zones.push({ type: 'boost', shape: 'rect', x: m.x - 28, y: m.y - 28, w: 56, h: 56, dx: dirOut[0], dy: dirOut[1], force: 520 });
    } else if (f === 'bumper') {
      if (straight) bumpers.push({ x: m.x, y: m.y, r: 15 });
      else bumpers.push({ x: m.x + (dirIn[0] - dirOut[0]) * CELL * 0.18, y: m.y + (dirIn[1] - dirOut[1]) * CELL * 0.18, r: 14 });
    } else if (f === 'block') {
      const s = CELL * 0.24;
      if (straight) blocks.push({ x: m.x - s / 2, y: m.y - s / 2, w: s, h: s });
      else { const bx = m.x + (dirIn[0] - dirOut[0]) * CELL * 0.22, by = m.y + (dirIn[1] - dirOut[1]) * CELL * 0.22; blocks.push({ x: bx - s / 2, y: by - s / 2, w: s, h: s }); }
    } else if (f === 'spinner') {
      spinners.push({ x: m.x, y: m.y, r: CELL * 0.3, arms: R() < 0.5 ? 2 : 4, speed: (0.9 + R() * 0.8 + prog * 0.6) * (R() < 0.5 ? 1 : -1), angle: R() * Math.PI });
    } else if (f === 'mover') {
      const axis = straight ? [dirOut[1], dirOut[0]].map(Math.abs) : [Math.abs(dirIn[0]) ? 0 : 1, Math.abs(dirIn[0]) ? 1 : 0];
      const w = axis[0] ? 30 : 46, h = axis[0] ? 46 : 30;
      movers.push({ cx: m.x, cy: m.y, ax: axis[0], ay: axis[1], range: CELL * 0.32, w, h, speed: 1 + R() * 0.8 + prog * 0.5, phase: R() * 6.28 });
    }
  }
  // extra cells: water/lava ponds, or bunkers
  for (const c of set.values()) {
    if (c.path >= 0) continue;
    const m = ctr([c.x, c.y]);
    const fw = world.features.water || 0, fs = world.features.sand || 0;
    if (fw && R() < 0.35 + fw * 0.4) zones.push({ type: world.hazard, shape: 'circle', x: m.x + (R() - .5) * 20, y: m.y + (R() - .5) * 20, r: CELL * (0.3 + R() * 0.1) });
    else if (fs && R() < 0.6) zones.push({ type: 'sand', shape: 'circle', x: m.x, y: m.y, r: CELL * 0.3 });
    else if (R() < 0.3) bumpers.push({ x: m.x, y: m.y, r: 16 });
  }

  let turns = 0;
  for (let i = 1; i < path.length - 1; i++) { const a = path[i - 1], b = path[i + 1]; if (a[0] !== b[0] && a[1] !== b[1]) turns++; }
  const hard = spinners.length + movers.length;
  const par = Math.max(2, Math.min(6, 2 + Math.ceil(turns / 2) + Math.floor(len / 6) + (hard > 2 ? 1 : 0)));

  const s = path[0], e = path[path.length - 1];
  return {
    world: wi, hole: hi, par, len,
    start: { x: s[0] * CELL + CELL / 2, y: s[1] * CELL + CELL * 0.62 },
    cup: { x: e[0] * CELL + CELL / 2, y: e[1] * CELL + CELL / 2 },
    cells: [...set.values()].map(c => ({ x: c.x * CELL, y: c.y * CELL, w: CELL, h: CELL, path: c.path })),
    walls, zones, bumpers, blocks, spinners, movers,
    bounds: { x: 0, y: 0, w: COLS * CELL, h: ROWS * CELL },
  };
}

function mergeSegments(segs) {
  const h = segs.filter(s => s[1] === s[3]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const v = segs.filter(s => s[0] === s[2]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const list of [h, v]) {
    let cur = null;
    for (const s of list) {
      const horiz = s[1] === s[3];
      if (cur && (horiz ? (cur[1] === s[1] && cur[2] === s[0]) : (cur[0] === s[0] && cur[3] === s[1]))) { cur[2] = s[2]; cur[3] = s[3]; }
      else { if (cur) out.push(cur); cur = [...s]; }
    }
    if (cur) out.push(cur);
  }
  return out;
}

// Rotates the hole 90° so it fits landscape screens (Steam / tablets) without changing gameplay.
export function toLandscape(h) {
  const H = h.bounds.h;
  const P = (p) => ({ x: p.y, y: p.x });         // transpose
  const rect = (r) => ({ ...r, x: r.y, y: r.x, w: r.h, h: r.w });
  return {
    ...h, landscape: true,
    start: P(h.start), cup: P(h.cup),
    cells: h.cells.map(rect),
    walls: h.walls.map(w => ({ a: P(w.a), b: P(w.b) })),
    zones: h.zones.map(z => {
      const n = z.shape === 'rect' ? rect(z) : { ...z, x: z.y, y: z.x };
      if ('dx' in z) { n.dx = z.dy; n.dy = z.dx; }
      return n;
    }),
    bumpers: h.bumpers.map(b => ({ ...b, x: b.y, y: b.x })),
    blocks: h.blocks.map(rect),
    spinners: h.spinners.map(s => ({ ...s, x: s.y, y: s.x, speed: -s.speed })),
    movers: h.movers.map(m => ({ ...m, cx: m.cy, cy: m.cx, ax: m.ay, ay: m.ax, w: m.h, h: m.w })),
    bounds: { x: 0, y: 0, w: H, h: h.bounds.w },
  };
}
