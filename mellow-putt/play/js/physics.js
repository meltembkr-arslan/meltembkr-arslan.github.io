// Ball simulation: rolling friction, terrain zones, walls, moving obstacles and the cup.
import { BALL_R, CUP_R } from './levels.js';

export const MAX_SHOT = 1150;           // px/s at full power
const WALL_R = BALL_R + 4;              // walls are drawn ~8px thick
const REST = 0.72;                      // wall restitution

export function createSim(hole) {
  return {
    hole, t: 0,
    ball: { x: hole.start.x, y: hole.start.y, vx: 0, vy: 0, z: 1, moving: false },
    lastRest: { ...hole.start },
    restTimer: 0, sunk: false, sinkT: 0, onIce: false, onSand: false,
    events: [],
  };
}

function inZone(z, x, y) {
  if (z.shape === 'circle') { const dx = x - z.x, dy = y - z.y; return dx * dx + dy * dy < z.r * z.r; }
  return x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
}
export function moverPos(m, t) {
  const s = Math.sin(t * m.speed + m.phase), c = Math.cos(t * m.speed + m.phase);
  return { x: m.cx + m.ax * s * m.range - m.w / 2, y: m.cy + m.ay * s * m.range - m.h / 2,
           vx: m.ax * c * m.range * m.speed, vy: m.ay * c * m.range * m.speed };
}
export function spinnerAngle(s, t) { return s.angle + t * s.speed; }

function collideSegment(b, ax, ay, bx, by, rad, vcx = 0, vcy = 0, restitution = REST) {
  const ex = bx - ax, ey = by - ay;
  const len2 = ex * ex + ey * ey || 1;
  let u = ((b.x - ax) * ex + (b.y - ay) * ey) / len2;
  u = Math.max(0, Math.min(1, u));
  const px = ax + ex * u, py = ay + ey * u;
  let dx = b.x - px, dy = b.y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rad * rad) return 0;
  const d = Math.sqrt(d2) || 0.0001;
  const nx = dx / d, ny = dy / d;
  b.x = px + nx * rad; b.y = py + ny * rad;
  const rvx = b.vx - vcx, rvy = b.vy - vcy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    b.vx -= (1 + restitution) * vn * nx; b.vy -= (1 + restitution) * vn * ny;
    return -vn;
  }
  return 0;
}
function collideRect(b, r, vcx, vcy) {
  const cx = Math.max(r.x, Math.min(b.x, r.x + r.w)), cy = Math.max(r.y, Math.min(b.y, r.y + r.h));
  let dx = b.x - cx, dy = b.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= BALL_R * BALL_R) return 0;
  let nx, ny, d = Math.sqrt(d2);
  if (d < 0.001) { // center inside the rect: push out along the shallowest axis
    const l = b.x - r.x, rr = r.x + r.w - b.x, tp = b.y - r.y, bt = r.y + r.h - b.y;
    const m = Math.min(l, rr, tp, bt);
    nx = m === l ? -1 : m === rr ? 1 : 0; ny = m === tp ? -1 : m === bt ? 1 : 0;
    b.x += nx * (m + BALL_R); b.y += ny * (m + BALL_R);
  } else { nx = dx / d; ny = dy / d; b.x = cx + nx * BALL_R; b.y = cy + ny * BALL_R; }
  const rvx = b.vx - vcx, rvy = b.vy - vcy, vn = rvx * nx + rvy * ny;
  if (vn < 0) { b.vx -= (1 + REST) * vn * nx; b.vy -= (1 + REST) * vn * ny; return -vn; }
  return 0;
}

export function shoot(sim, angle, power) {
  const b = sim.ball;
  sim.lastRest = { x: b.x, y: b.y };
  b.vx = Math.cos(angle) * power * MAX_SHOT; b.vy = Math.sin(angle) * power * MAX_SHOT;
  b.moving = true; sim.restTimer = 0;
}

export function step(sim, dt) {
  const h = sim.hole, b = sim.ball;
  sim.t += dt;
  if (sim.sunk) { sim.sinkT += dt; b.x += (h.cup.x - b.x) * Math.min(1, dt * 12); b.y += (h.cup.y - b.y) * Math.min(1, dt * 12); b.z = Math.max(0, 1 - sim.sinkT * 3); return; }
  if (!b.moving) return;
  const N = 8, d = dt / N;
  for (let i = 0; i < N; i++) {
    const t = sim.t - dt + d * (i + 1);
    let fric = 1.05, decel = 34; sim.onIce = false; sim.onSand = false;
    for (const z of h.zones) {
      if (!inZone(z, b.x, b.y)) continue;
      if (z.type === 'sand') { fric = 4.6; decel = 90; sim.onSand = true; }
      else if (z.type === 'ice') { fric = 0.18; decel = 6; sim.onIce = true; }
      else if (z.type === 'slope') { b.vx += z.dx * z.force * d; b.vy += z.dy * z.force * d; }
      else if (z.type === 'boost') { b.vx += z.dx * 2600 * d; b.vy += z.dy * 2600 * d; if (!sim._boosted) { sim.events.push({ type: 'boost' }); sim._boosted = true; } }
      else if (z.type === 'water' || z.type === 'lava') {
        sim.events.push({ type: 'hazard', kind: z.type, x: b.x, y: b.y });
        b.x = sim.lastRest.x; b.y = sim.lastRest.y; b.vx = b.vy = 0; b.moving = false;
        return;
      }
    }
    if (!h.zones.some(z => z.type === 'boost' && inZone(z, b.x, b.y))) sim._boosted = false;
    // friction
    let sp = Math.hypot(b.vx, b.vy);
    if (sp > 0) {
      const ns = Math.max(0, sp - (sp * fric + decel) * d);
      b.vx *= ns / sp; b.vy *= ns / sp; sp = ns;
    }
    // cup gravity / capture
    const cx = h.cup.x - b.x, cy = h.cup.y - b.y, cd = Math.hypot(cx, cy);
    if (cd < CUP_R + 6) {
      const pull = 900 * (1 - cd / (CUP_R + 6));
      b.vx += cx / (cd || 1) * pull * d; b.vy += cy / (cd || 1) * pull * d;
      if (cd < CUP_R - 3 && sp < 560) { sim.sunk = true; b.moving = false; sim.events.push({ type: 'sink' }); return; }
      if (cd < CUP_R - 3 && sp >= 560 && !sim._lip) { sim._lip = true; sim.events.push({ type: 'lip' }); b.vx *= 0.82; b.vy *= 0.82; }
    } else sim._lip = false;
    b.x += b.vx * d; b.y += b.vy * d;
    // collisions
    let hit = 0;
    for (const w of h.walls) hit = Math.max(hit, collideSegment(b, w.a.x, w.a.y, w.b.x, w.b.y, WALL_R));
    for (const r of h.blocks) hit = Math.max(hit, collideRect(b, r, 0, 0));
    for (const m of h.movers) { const p = moverPos(m, t); hit = Math.max(hit, collideRect(b, { x: p.x, y: p.y, w: m.w, h: m.h }, p.vx, p.vy)); }
    for (const s of h.spinners) {
      const a0 = spinnerAngle(s, t);
      for (let k = 0; k < s.arms; k++) {
        const a = a0 + k * Math.PI * 2 / s.arms;
        const ex = s.x + Math.cos(a) * s.r, ey = s.y + Math.sin(a) * s.r;
        // contact velocity of the arm at the ball's projected point (ω × r)
        const rx = b.x - s.x, ry = b.y - s.y;
        hit = Math.max(hit, collideSegment(b, s.x, s.y, ex, ey, BALL_R + 4, -s.speed * ry, s.speed * rx, 0.6));
      }
    }
    for (const bp of h.bumpers) {
      const dx = b.x - bp.x, dy = b.y - bp.y, dd = Math.hypot(dx, dy), rr = bp.r + BALL_R;
      if (dd < rr) {
        const nx = dx / (dd || 1), ny = dy / (dd || 1);
        b.x = bp.x + nx * rr; b.y = bp.y + ny * rr;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) { b.vx -= 2.15 * vn * nx; b.vy -= 2.15 * vn * ny; const s2 = Math.hypot(b.vx, b.vy); if (s2 < 260) { b.vx *= 260 / s2; b.vy *= 260 / s2; } sim.events.push({ type: 'bumper', x: bp.x, y: bp.y }); bp.flash = 1; }
      }
    }
    if (hit > 40) sim.events.push({ type: 'wall', v: hit });
  }
  const sp = Math.hypot(b.vx, b.vy);
  const onSlope = h.zones.some(z => (z.type === 'slope' || z.type === 'boost') && inZone(z, b.x, b.y));
  if (sp < (onSlope ? 14 : 7)) {
    sim.restTimer += dt;
    if (!onSlope || sim.restTimer > 0.6) { b.vx = b.vy = 0; b.moving = false; sim.events.push({ type: 'rest' }); }
  } else sim.restTimer = 0;
}
