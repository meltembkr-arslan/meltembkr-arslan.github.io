// Isometric 3D renderer (three.js, orthographic camera). The game itself stays 2D:
// physics run on the ground plane, and game (x, y) maps to three.js (x, 0, y).
import * as THREE from '../vendor/three.module.min.js';
import { BALL_R, CUP_R } from './levels.js';
import { moverPos, spinnerAngle } from './physics.js';

const PITCH = THREE.MathUtils.degToRad(36);   // near true isometric (35.26°)
const WALL_H = 16, WALL_T = 10, BASE = 26;

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const col = (h) => new THREE.Color(h);
function shade(hex, amt) { const c = col(hex); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt))); return c; }

export class Renderer3D {
  constructor(canvas) {
    this.c = canvas;
    const gl = this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.outputColorSpace = THREE.SRGBColorSpace; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 8000);
    this.ray = new THREE.Raycaster(); this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    // 2D overlay for drifting particles (petals, snow, fireflies...)
    this.ov = document.createElement('canvas'); this.ov.id = 'ambient';
    this.ov.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none';
    canvas.after(this.ov); this.octx = this.ov.getContext('2d');
    this.topInset = 128; this.bottomInset = 24; this.yaw = Math.PI / 4;
    this.fx = []; this.rings = []; this.ambient = [];
    this.resize();
  }
  resize() {
    this.W = window.innerWidth; this.H = window.innerHeight; this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.gl.setPixelRatio(this.dpr); this.gl.setSize(this.W, this.H, false);
    this.ov.width = Math.round(this.W * this.dpr); this.ov.height = Math.round(this.H * this.dpr);
    if (this.hole) this.fit();
  }

  // ---------- camera ----------
  axes(yaw) {
    const f = new THREE.Vector3(-Math.sin(yaw) * Math.cos(PITCH), -Math.sin(PITCH), -Math.cos(yaw) * Math.cos(PITCH));
    const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
    const u = new THREE.Vector3().crossVectors(r, f).normalize();
    return { f, r, u };
  }
  extents(hole, yaw) {
    const { r, u } = this.axes(yaw); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const v = new THREE.Vector3();
    for (const c of hole.cells) for (const [px, pz] of [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]]) for (const py of [-BASE, WALL_H + 40]) {
      v.set(px, py, pz); const a = v.dot(r), b = v.dot(u);
      x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
    }
    return { x0, x1, y0, y1 };
  }
  zoomFor(hole, yaw) {
    const e = this.extents(hole, yaw), pad = 18;
    return Math.min((this.W - pad * 2) / (e.x1 - e.x0), (this.H - this.topInset - this.bottomInset) / (e.y1 - e.y0));
  }
  // Picks orientation (normal / transposed course, two camera yaws) that shows the hole biggest,
  // preferring views where the tee is near the bottom of the screen.
  bestView(normal, transposed) {
    let best = null;
    for (const [land, h] of [[false, normal], [true, transposed]]) for (const yaw of [Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4]) {
      const z = this.zoomFor(h, yaw), { u } = this.axes(yaw);
      const s = new THREE.Vector3(h.start.x, 0, h.start.y).dot(u), cu = new THREE.Vector3(h.cup.x, 0, h.cup.y).dot(u);
      const score = z * (s < cu ? 1.04 : 1);   // tee lower than the cup reads naturally
      if (!best || score > best.score + 1e-6) best = { land, yaw, score };
    }
    return best;
  }
  fit() {
    const h = this.hole, yaw = this.yaw, { r, u } = this.axes(yaw), e = this.extents(h, yaw);
    const fitZ = this.zoomFor(h, yaw);
    // phones: never let the ball get tiny; zoom in and follow the ball instead
    const minZ = Math.min(0.95, Math.max(0.62, Math.min(this.W, this.H) / 560));
    this.zoom = Math.min(Math.max(fitZ, minZ), 2.2);
    this.follow = fitZ < minZ * 0.98;
    this.center = { a: (e.x0 + e.x1) / 2, b: (e.y0 + e.y1) / 2 };
    if (this.follow) { const s = h.start, c = h.cup; this.focus = this.focusFor(s.x, s.y); }
    this.place(this.follow ? this.focus : this.center);
  }
  focusFor(x, y) {
    const { r, u } = this.axes(this.yaw), h = this.hole, k = 0.35;
    const fx = x + (h.cup.x - x) * k, fz = y + (h.cup.y - y) * k;
    const v = new THREE.Vector3(fx, 0, fz), e = this.extents(h, this.yaw);
    const halfW = this.W / 2 / this.zoom, availH = (this.H - this.topInset - this.bottomInset) / this.zoom;
    const clamp = (val, lo, hi) => lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, val));
    return { a: clamp(v.dot(r), e.x0 + halfW - 30, e.x1 - halfW + 30), b: clamp(v.dot(u), e.y0 + availH / 2 - 30, e.y1 - availH / 2 + 30) };
  }
  place(c) {
    const { f, r, u } = this.axes(this.yaw), zoom = this.zoom, cam = this.cam;
    const availMid = this.topInset + (this.H - this.topInset - this.bottomInset) / 2;
    const shift = (availMid - this.H / 2) / zoom;
    const target = r.clone().multiplyScalar(c.a).add(u.clone().multiplyScalar(c.b + shift));
    cam.left = -this.W / 2; cam.right = this.W / 2; cam.top = this.H / 2; cam.bottom = -this.H / 2; cam.zoom = zoom;
    cam.position.copy(target).addScaledVector(f, -3000); cam.up.set(0, 1, 0); cam.lookAt(target);
    cam.near = 10; cam.far = 7000; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  screenToGround(px, py) {
    const ndc = new THREE.Vector2(px / this.W * 2 - 1, -(py / this.H) * 2 + 1);
    this.ray.setFromCamera(ndc, this.cam); const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.ground, p) ? { x: p.x, y: p.z } : null;
  }

  // ---------- scene build ----------
  dispose() {
    if (!this.scene) return;
    this.scene.traverse(o => { o.geometry?.dispose(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(mm => { mm.map?.dispose(); mm.dispose(); }); });
  }
  setHole(hole, world, yaw = this.yaw) {
    this.dispose();
    this.hole = hole; this.world = world; this.yaw = yaw; this.fit();
    const W = world, S = this.scene = new THREE.Scene(), B = hole.bounds;
    const R = rng(hole.world * 7919 + hole.hole * 104729 + (hole.landscape ? 1 : 0));
    const night = ['night', 'stars', 'volcano'].includes(W.scenery);
    S.background = col(W.sky[1]);
    const ccx = B.w / 2, ccz = B.h / 2;
    // light
    S.add(new THREE.HemisphereLight(night ? 0xb8c4ff : col(W.sky[0]), col(W.ground), night ? 1.7 : 1.15));
    const sun = new THREE.DirectionalLight(night ? 0xd6dcff : 0xfff0d8, night ? 1.6 : 2.1);
    sun.position.set(ccx - 500, 900, ccz - 650); sun.target.position.set(ccx, 0, ccz);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -1000; sc.right = 1000; sc.top = 1000; sc.bottom = -1000; sc.near = 100; sc.far = 2600;
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 1.5; sun.shadow.radius = 5;
    S.add(sun, sun.target);
    // ground
    const gTex = this.noiseTexture(W.ground, 256, 0.06); gTex.wrapS = gTex.wrapT = THREE.RepeatWrapping; gTex.repeat.set(30, 30);
    const groundM = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ map: gTex, roughness: 1 }));
    groundM.rotation.x = -Math.PI / 2; groundM.position.set(ccx, -BASE, ccz); groundM.receiveShadow = true; S.add(groundM);

    // course surface (one painted texture across the grid, cut out where water and the cup are)
    const surf = this.paintSurface(hole, W, R);
    const grassMat = new THREE.MeshStandardMaterial({ map: surf, roughness: 0.92, alphaTest: 0.5 });
    const earthMat = new THREE.MeshStandardMaterial({ color: shade(W.wallSide, -0.12), roughness: 1 });
    for (const c of hole.cells) {
      const g = new THREE.PlaneGeometry(c.w, c.h); g.rotateX(-Math.PI / 2); g.translate(c.x + c.w / 2, 0, c.y + c.h / 2);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / B.w, 1 - p.getZ(i) / B.h);
      const m = new THREE.Mesh(g, grassMat); m.receiveShadow = true; S.add(m);
    }
    // walls
    const wallMat = new THREE.MeshStandardMaterial({ color: col(W.wall), roughness: 0.75 });
    const capMat = new THREE.MeshStandardMaterial({ color: shade(W.wall, 0.06), roughness: 0.6 });
    for (const w of hole.walls) {
      const dx = w.b.x - w.a.x, dz = w.b.y - w.a.y, L = Math.hypot(dx, dz);
      const m = new THREE.Mesh(new THREE.BoxGeometry(L + WALL_T, WALL_H, WALL_T), wallMat);
      m.position.set((w.a.x + w.b.x) / 2, WALL_H / 2, (w.a.y + w.b.y) / 2); m.rotation.y = -Math.atan2(dz, dx);
      m.castShadow = m.receiveShadow = true; S.add(m);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(L + WALL_T + 1, 2, WALL_T + 1), capMat);
      cap.position.set(m.position.x, WALL_H + 1, m.position.z); cap.rotation.y = m.rotation.y; cap.receiveShadow = true; S.add(cap);
      // earth skirt under the wall: the course reads as a raised plinth, hollow inside so ponds and the cup show
      const sk = new THREE.Mesh(new THREE.BoxGeometry(L + WALL_T, BASE, WALL_T), earthMat);
      sk.position.set(m.position.x, -BASE / 2, m.position.z); sk.rotation.y = m.rotation.y; sk.castShadow = sk.receiveShadow = true; S.add(sk);
    }
    for (const b of hole.blocks) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, 24, b.h), wallMat);
      m.position.set(b.x + b.w / 2, 12, b.y + b.h / 2); m.castShadow = m.receiveShadow = true; S.add(m);
    }
    // ponds / lava pools
    this.pools = [];
    for (const z of hole.zones) {
      if (z.type !== 'water' && z.type !== 'lava') continue;
      const lava = z.type === 'lava';
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(z.r, z.r, 10, 48, 1, true), new THREE.MeshStandardMaterial({ color: shade(W.wallSide, -0.2), roughness: 1, side: THREE.BackSide }));
      wall.position.set(z.x, -5, z.y); S.add(wall);
      const mat = lava ? new THREE.MeshStandardMaterial({ color: 0xa8341a, emissive: 0xff4a10, emissiveIntensity: 0.9, roughness: 0.6 })
                       : new THREE.MeshStandardMaterial({ color: 0x3d7f99, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.94 });
      const surfM = new THREE.Mesh(new THREE.CircleGeometry(z.r, 48), mat); surfM.rotation.x = -Math.PI / 2; surfM.position.set(z.x, -4, z.y); surfM.receiveShadow = true; S.add(surfM);
      const rip = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: lava ? 0xffd08a : 0xffffff, transparent: true, opacity: 0.4 }));
      rip.rotation.x = -Math.PI / 2; rip.position.set(z.x, -3.8, z.y); S.add(rip);
      this.pools.push({ z, mat, rip, lava });
    }
    // ice sheen
    for (const z of hole.zones) if (z.type === 'ice') {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(z.w - 4, z.h - 4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.35 }));
      m.rotation.x = -Math.PI / 2; m.position.set(z.x + z.w / 2, 0.4, z.y + z.h / 2); m.receiveShadow = true; S.add(m);
    }
    // animated slope / boost arrows
    this.arrows = [];
    for (const z of hole.zones) if (z.type === 'slope' || z.type === 'boost') {
      const g = new THREE.Group(); g.position.set(z.x + z.w / 2, 0.6, z.y + z.h / 2); g.rotation.y = -Math.atan2(z.dy, z.dx);
      const mat = new THREE.MeshBasicMaterial({ color: z.type === 'boost' ? col(W.accent) : 0xffffff, transparent: true, opacity: z.type === 'boost' ? 0.9 : 0.35 });
      const n = z.type === 'boost' ? 3 : 6;
      for (let i = 0; i < n; i++) {
        const sh = new THREE.Shape(); sh.moveTo(-6, -11); sh.lineTo(4, 0); sh.lineTo(-6, 11); sh.lineTo(-2, 11); sh.lineTo(8, 0); sh.lineTo(-2, -11);
        const a = new THREE.Mesh(new THREE.ShapeGeometry(sh), mat); a.rotation.x = -Math.PI / 2;
        a.userData.i = i; a.userData.lane = z.type === 'boost' ? 0 : (i % 2 ? 28 : -28); g.add(a);
      }
      g.userData = { z, len: z.type === 'boost' ? 40 : z.w - 30 }; S.add(g); this.arrows.push(g);
    }
    // bumpers
    const brass = new THREE.MeshStandardMaterial({ color: 0xb8955a, metalness: 0.75, roughness: 0.32, emissive: 0x000000 });
    this.bumpers = hole.bumpers.map(b => {
      const g = new THREE.Group(); g.position.set(b.x, 0, b.y);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r * 1.05, 14, 32), brass.clone()); body.position.y = 7; body.castShadow = true; g.add(body);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(b.r * 0.55, b.r * 0.55, 2, 32), new THREE.MeshStandardMaterial({ color: col(W.wall), roughness: 0.5 })); top.position.y = 15; g.add(top);
      S.add(g); return { b, g, body };
    });
    // spinners
    this.spinners = hole.spinners.map(s => {
      const g = new THREE.Group(); g.position.set(s.x, 0, s.y);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(9, 11, 30, 24), new THREE.MeshStandardMaterial({ color: shade(W.wallSide, -0.05), roughness: 0.6 })); hub.position.y = 15; hub.castShadow = true; g.add(hub);
      const rot = new THREE.Group(); g.add(rot);
      for (let k = 0; k < s.arms; k++) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(s.r, 10, 8), wallMat); arm.position.set(s.r / 2, 9, 0); arm.castShadow = true;
        const holder = new THREE.Group(); holder.rotation.y = -k * Math.PI * 2 / s.arms; holder.add(arm); rot.add(holder);
      }
      const cap = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 8), brass); cap.position.y = 31; g.add(cap);
      S.add(g); return { s, rot };
    });
    // movers
    const moverMat = new THREE.MeshStandardMaterial({ color: col(W.accent), roughness: 0.55 });
    this.movers = hole.movers.map(m => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(m.w, 20, m.h), moverMat); mesh.castShadow = mesh.receiveShadow = true; mesh.position.y = 10; S.add(mesh); return { m, mesh }; });
    // cup
    const cupIn = new THREE.Mesh(new THREE.CylinderGeometry(CUP_R, CUP_R, 22, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.6, side: THREE.BackSide }));
    cupIn.position.set(hole.cup.x, -11, hole.cup.y); S.add(cupIn);
    const cupBot = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 32), new THREE.MeshStandardMaterial({ color: 0x1a1d1a })); cupBot.rotation.x = -Math.PI / 2; cupBot.position.set(hole.cup.x, -20, hole.cup.y); S.add(cupBot);
    // flag
    const flag = this.flag = new THREE.Group(); flag.position.set(hole.cup.x, 0, hole.cup.y);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.4, transparent: true });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 78, 8), poleMat); pole.position.y = 39 - 8; pole.castShadow = true; flag.add(pole);
    const clothG = new THREE.PlaneGeometry(34, 20, 10, 1); clothG.translate(17, 0, 0);
    const clothMat = new THREE.MeshStandardMaterial({ color: night ? col(W.accent) : 0xb5483a, roughness: 0.8, side: THREE.DoubleSide, transparent: true });
    const cloth = this.cloth = new THREE.Mesh(clothG, clothMat); cloth.position.y = 60; cloth.castShadow = true; flag.add(cloth);
    this.flagMats = [poleMat, clothMat]; this.clothBase = clothG.attributes.position.array.slice(); S.add(flag);
    // ball
    const ball = this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32 }));
    ball.castShadow = true; ball.scale.setScalar(1.2); S.add(ball);
    this.idleRing = new THREE.Mesh(new THREE.RingGeometry(BALL_R + 5, BALL_R + 7, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
    this.idleRing.rotation.x = -Math.PI / 2; S.add(this.idleRing);
    // aim guide
    const dotG = new THREE.CircleGeometry(4.2, 14); dotG.rotateX(-Math.PI / 2);
    this.dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
    this.dots = new THREE.InstancedMesh(dotG, this.dotMat, 24); this.dots.count = 0; this.dots.frustumCulled = false; S.add(this.dots);
    this.powerRing = new THREE.Mesh(new THREE.RingGeometry(20, 23.5, 48, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })); this.powerRing.rotation.x = -Math.PI / 2; this.powerRing.visible = false; S.add(this.powerRing);
    this.powerBg = new THREE.Mesh(new THREE.RingGeometry(20, 23.5, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 })); this.powerBg.rotation.x = -Math.PI / 2; this.powerBg.visible = false; S.add(this.powerBg);
    this._lastPower = -1;
    // particles
    const PMAX = 240; this.pGeo = new THREE.BufferGeometry();
    this.pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PMAX * 3), 3));
    this.pGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(PMAX * 3), 3));
    const dot = document.createElement('canvas'); dot.width = dot.height = 32; const dx = dot.getContext('2d'); const rg = dx.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, '#fff'); rg.addColorStop(0.55, 'rgba(255,255,255,0.9)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); dx.fillStyle = rg; dx.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(this.pGeo, new THREE.PointsMaterial({ size: 6, map: new THREE.CanvasTexture(dot), vertexColors: true, sizeAttenuation: false, transparent: true, depthWrite: false, opacity: 0.95 }));
    this.points.frustumCulled = false; S.add(this.points); this.fx = []; this.rings.forEach(r => r.mesh.geometry.dispose()); this.rings = [];
    // scenery
    this.buildScenery(S, hole, W, R);
    S.fog = new THREE.Fog(col(W.sky[1]), 3000 - 200, 3000 + 1600);
    this.initAmbient();
  }

  noiseTexture(hex, size, amt) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d');
    x.fillStyle = hex; x.fillRect(0, 0, size, size);
    const R = rng(size * 31);
    for (let i = 0; i < size * size / 6; i++) { x.fillStyle = R() < 0.5 ? `rgba(255,255,255,${amt * R()})` : `rgba(0,0,0,${amt * 1.4 * R()})`; x.fillRect(R() * size, R() * size, 2, 2); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  paintSurface(h, W, R) {
    const B = h.bounds, k = Math.min(2, 2048 / Math.max(B.w, B.h));
    const cv = document.createElement('canvas'); cv.width = Math.round(B.w * k); cv.height = Math.round(B.h * k);
    const x = cv.getContext('2d'); x.scale(k, k);
    x.fillStyle = W.grass[0]; x.fillRect(0, 0, B.w, B.h);
    // mowing stripes along the long axis
    x.fillStyle = W.grass[1]; const vertical = B.h >= B.w;
    for (let i = 0; i < (vertical ? B.w : B.h); i += 50) { if ((i / 50) % 2) continue; vertical ? x.fillRect(i, 0, 25, B.h) : x.fillRect(0, i, B.w, 25); }
    for (let i = 0; i < 9000; i++) { x.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)'; x.fillRect(R() * B.w, R() * B.h, 1.2, 2.2); }
    // soft light falloff toward the cup
    const lg = x.createRadialGradient(h.cup.x, h.cup.y, 0, h.cup.x, h.cup.y, 140); lg.addColorStop(0, 'rgba(255,255,235,0.10)'); lg.addColorStop(1, 'rgba(255,255,235,0)'); x.fillStyle = lg; x.fillRect(0, 0, B.w, B.h);
    // edge occlusion along walls
    x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 16; x.beginPath(); for (const w of h.walls) { x.moveTo(w.a.x, w.a.y); x.lineTo(w.b.x, w.b.y); } x.stroke();
    for (const z of h.zones) {
      if (z.type === 'sand') {
        x.fillStyle = '#b89a6a'; x.beginPath(); x.arc(z.x, z.y, z.r + 2.5, 0, 7); x.fill();
        const g = x.createRadialGradient(z.x - z.r * .3, z.y - z.r * .3, 2, z.x, z.y, z.r); g.addColorStop(0, '#eadcb8'); g.addColorStop(1, '#d6c296');
        x.fillStyle = g; x.beginPath(); x.arc(z.x, z.y, z.r, 0, 7); x.fill();
        x.save(); x.beginPath(); x.arc(z.x, z.y, z.r, 0, 7); x.clip(); x.strokeStyle = 'rgba(150,120,70,0.18)'; x.lineWidth = 1;
        for (let r = 6; r < z.r * 2; r += 6) { x.beginPath(); x.arc(z.x + z.r * 0.6, z.y - z.r * 0.4, r, 0, 7); x.stroke(); } x.restore();
      } else if (z.type === 'ice') {
        const g = x.createLinearGradient(z.x, z.y, z.x + z.w, z.y + z.h); g.addColorStop(0, '#eef6fa'); g.addColorStop(1, '#c9dde8');
        x.fillStyle = g; x.fillRect(z.x + 2, z.y + 2, z.w - 4, z.h - 4);
        x.strokeStyle = 'rgba(255,255,255,0.7)'; x.lineWidth = 1.2; for (let i = 0; i < 6; i++) { const a = z.x + R() * z.w, b = z.y + R() * z.h; x.beginPath(); x.moveTo(a, b); x.lineTo(a + 16 + R() * 20, b - 10 - R() * 20); x.stroke(); }
      } else if (z.type === 'slope') {
        const g = z.dx ? x.createLinearGradient(z.x, 0, z.x + z.w, 0) : x.createLinearGradient(0, z.y, 0, z.y + z.h);
        const a = 'rgba(255,255,255,0.10)', b = 'rgba(0,0,0,0.10)'; const pos = (z.dx || z.dy) > 0;
        g.addColorStop(0, pos ? a : b); g.addColorStop(1, pos ? b : a); x.fillStyle = g; x.fillRect(z.x, z.y, z.w, z.h);
      } else if (z.type === 'boost') {
        x.fillStyle = 'rgba(30,30,40,0.45)'; x.beginPath(); x.roundRect(z.x, z.y, z.w, z.h, 8); x.fill();
      }
    }
    // tee box
    x.fillStyle = 'rgba(255,255,255,0.16)'; x.beginPath(); x.roundRect(h.start.x - 20, h.start.y - 20, 40, 40, 6); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.55)'; for (const s of [-1, 1]) { x.beginPath(); x.arc(h.start.x + s * 26, h.start.y, 3, 0, 7); x.fill(); }
    // banks, then cut holes for water and the cup
    for (const z of h.zones) if (z.type === 'water' || z.type === 'lava') { x.fillStyle = z.type === 'lava' ? '#2b2220' : '#cfc3a0'; x.beginPath(); x.arc(z.x, z.y, z.r + 5, 0, 7); x.fill(); }
    x.fillStyle = 'rgba(255,255,255,0.3)'; x.beginPath(); x.arc(h.cup.x, h.cup.y, CUP_R + 3.5, 0, 7); x.fill();
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000';
    for (const z of h.zones) if (z.type === 'water' || z.type === 'lava') { x.beginPath(); x.arc(z.x, z.y, z.r, 0, 7); x.fill(); }
    x.beginPath(); x.arc(h.cup.x, h.cup.y, CUP_R, 0, 7); x.fill();
    x.globalCompositeOperation = 'source-over';
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.gl.capabilities.getMaxAnisotropy(); return t;
  }

  buildScenery(S, h, W, R) {
    const B = h.bounds, cx = B.w / 2, cz = B.h / 2;
    const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: col(c), roughness: 0.9, flatShading: true, ...o });
    const mats = {}; const m = (c, o) => mats[c] || (mats[c] = M(c, o));
    const geo = { ico: new THREE.IcosahedronGeometry(1, 0), ico1: new THREE.IcosahedronGeometry(1, 1), cone: new THREE.ConeGeometry(1, 1, 7), cyl: new THREE.CylinderGeometry(1, 1, 1, 7), dodec: new THREE.DodecahedronGeometry(1, 0), box: new THREE.BoxGeometry(1, 1, 1), oct: new THREE.OctahedronGeometry(1, 0) };
    const mesh = (g, mat, x, y, z, sx, sy, sz, ry = 0) => { const o = new THREE.Mesh(geo[g], mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; S.add(o); return o; };
    const Y = -BASE;
    const tree = (x, z, s, leaf, trunk = '#6b5040') => { mesh('cyl', m(trunk), x, Y + 10 * s, z, 3 * s, 20 * s, 3 * s); const l = mesh('ico', m(leaf), x, Y + 30 * s, z, 20 * s, 18 * s, 20 * s, R() * 3); l.rotation.x = R(); mesh('ico', m(leaf), x + 8 * s, Y + 22 * s, z + 6 * s, 12 * s, 11 * s, 12 * s, R() * 3); };
    const pine = (x, z, s, c, snow) => { mesh('cyl', m('#5a4636'), x, Y + 6 * s, z, 2.5 * s, 12 * s, 2.5 * s); for (let i = 0; i < 3; i++) mesh('cone', m(c), x, Y + (18 + i * 13) * s, z, (17 - i * 4.5) * s, 20 * s, (17 - i * 4.5) * s, R() * 3); if (snow) mesh('cone', m('#f4f6f7'), x, Y + 50 * s, z, 5 * s, 8 * s, 5 * s); };
    const rock = (x, z, s, c) => { const r = mesh('dodec', m(c), x, Y + 4 * s, z, 12 * s, 8 * s, 10 * s, R() * 6); r.rotation.x = R() * 0.5; };
    const palm = (x, z, s) => { const lean = (R() - 0.5) * 0.4; for (let i = 0; i < 5; i++) mesh('cyl', m('#8c7155'), x + lean * i * 8 * s, Y + (5 + i * 9) * s, z, (3.2 - i * 0.3) * s, 9.5 * s, (3.2 - i * 0.3) * s); const tx = x + lean * 40 * s, ty = Y + 48 * s;
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const f = mesh('box', m('#5f8f5a'), tx + Math.cos(a) * 12 * s, ty - 3 * s, z + Math.sin(a) * 12 * s, 26 * s, 1.5 * s, 6 * s, -a); f.rotation.z = -0.35; } };
    const cactus = (x, z, s) => { mesh('cyl', m('#6f8f5c'), x, Y + 18 * s, z, 5 * s, 36 * s, 5 * s); mesh('cyl', m('#6f8f5c'), x + 9 * s, Y + 22 * s, z, 3.5 * s, 14 * s, 3.5 * s); mesh('cyl', m('#6f8f5c'), x - 9 * s, Y + 26 * s, z, 3.5 * s, 12 * s, 3.5 * s); };
    const reeds = (x, z, s) => { for (let i = 0; i < 6; i++) { const r = mesh('cyl', m('#5c7a55'), x + (R() - 0.5) * 14, Y + 12 * s, z + (R() - 0.5) * 14, 0.9, 24 * s * (0.7 + R() * 0.5), 0.9); r.rotation.z = (R() - 0.5) * 0.3; } };
    const coral = (x, z, s, c) => { for (let i = 0; i < 5; i++) { const b = mesh('cyl', m(c), x + (R() - 0.5) * 10, Y + 10 * s, z + (R() - 0.5) * 10, 2.2 * s, 20 * s * (0.6 + R() * 0.6), 2.2 * s); b.rotation.z = (R() - 0.5) * 0.9; b.rotation.x = (R() - 0.5) * 0.9; } };
    const crystal = (x, z, s) => { const c = mesh('oct', M('#b9c3ea', { emissive: col('#5a6ab0'), emissiveIntensity: 0.6, roughness: 0.3 }), x, Y + 14 * s, z, 6 * s, 16 * s, 6 * s, R() * 3); c.rotation.z = (R() - 0.5) * 0.4; };
    const bush = (x, z, s, c) => mesh('ico1', m(c), x, Y + 5 * s, z, 9 * s, 6 * s, 9 * s, R() * 3);
    const water = (x, z, rx, rz) => { const p = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: 0x4f8ea6, roughness: 0.1, metalness: 0.15 })); p.rotation.x = -Math.PI / 2; p.scale.set(rx, rz, 1); p.position.set(x, Y + 0.3, z); p.receiveShadow = true; S.add(p); };
    const glow = (x, z, r) => { const p = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshStandardMaterial({ color: 0xff7a2e, emissive: 0xff5010, emissiveIntensity: 1.3 })); p.rotation.x = -Math.PI / 2; p.scale.set(r, r * 0.5, 1); p.rotation.z = R() * 3; p.position.set(x, Y + 0.3, z); S.add(p); };

    const sc = W.scenery;
    // big set pieces on the ground first
    if (sc === 'lake') for (let i = 0; i < 3; i++) water(cx + (R() - 0.5) * 2400, cz + (R() - 0.5) * 2400, 180 + R() * 220, 120 + R() * 160);
    if (sc === 'beach') { const p = new THREE.Mesh(new THREE.PlaneGeometry(4000, 9000), new THREE.MeshStandardMaterial({ color: 0x5aaab8, roughness: 0.12, metalness: 0.1 })); p.rotation.x = -Math.PI / 2; p.position.set(cx + 2700, Y + 0.3, cz); S.add(p); }
    if (sc === 'volcano') for (let i = 0; i < 12; i++) glow(cx + (R() - 0.5) * 2600, cz + (R() - 0.5) * 2600, 30 + R() * 80);
    if (sc === 'night') for (let i = 0; i < 4; i++) water(cx + (R() - 0.5) * 2400, cz + (R() - 0.5) * 2400, 160 + R() * 200, 110 + R() * 140);
    if (sc === 'lavender') { // planted rows (instanced)
      const g = new THREE.IcosahedronGeometry(1, 0), mat = M('#8e78b8'); const im = new THREE.InstancedMesh(g, mat, 1400); const d = new THREE.Object3D(); let n = 0;
      for (let row = -16; row <= 16 && n < 1400; row++) for (let i = -30; i <= 30 && n < 1400; i++) { const px = cx + i * 32 + (row % 2) * 16, pz = cz + row * 48; if (inside(px, pz, 50)) continue;
        d.position.set(px, Y + 6, pz); d.scale.set(11, 9 + R() * 3, 11); d.rotation.y = R() * 3; d.updateMatrix(); im.setMatrixAt(n++, d.matrix); }
      im.count = n; im.castShadow = true; im.receiveShadow = true; S.add(im);
    }
    function inside(x, z, mgn) { return h.cells.some(c => x > c.x - mgn && x < c.x + c.w + mgn && z > c.y - mgn && z < c.y + c.h + mgn); }
    // scattered props
    const span = Math.max(B.w, B.h) * 1.25;
    let placed = 0;
    for (let i = 0; i < 900 && placed < 170; i++) {
      const x = cx + (R() - 0.5) * span * 2, z = cz + (R() - 0.5) * span * 2;
      if (inside(x, z, 40)) continue;
      if (sc === 'beach' && x > cx + 700) continue;
      placed++; const s = 0.8 + R() * 0.6, r = R();
      switch (sc) {
        case 'lake': r < 0.6 ? tree(x, z, s, r < 0.3 ? '#5f8a52' : '#6f9658') : r < 0.8 ? bush(x, z, s, '#6b8f58') : rock(x, z, s, '#a4a79c'); break;
        case 'mountain': r < 0.7 ? pine(x, z, s, '#4d6f55', r < 0.2) : rock(x, z, s * 1.6, '#9a9c96'); break;
        case 'desert': r < 0.35 ? cactus(x, z, s) : rock(x, z, s * (1 + R()), r < 0.7 ? '#b88560' : '#a87454'); break;
        case 'beach': r < 0.5 ? palm(x, z, s) : r < 0.7 ? bush(x, z, s, '#7da36a') : rock(x, z, s, '#cbbd9a'); break;
        case 'forest': r < 0.55 ? tree(x, z, s * 1.1, ['#c47a3c', '#b55a32', '#d39b45', '#9c4a2e'][Math.floor(R() * 4)], '#5a4030') : r < 0.8 ? pine(x, z, s, '#5a6e4a') : rock(x, z, s, '#8f8a7e'); break;
        case 'snow': r < 0.7 ? pine(x, z, s, '#5a7d6e', true) : rock(x, z, s, '#d4dde3'); break;
        case 'blossom': r < 0.6 ? tree(x, z, s, r < 0.3 ? '#e7b7c3' : '#dca2b3', '#5a4038') : r < 0.8 ? bush(x, z, s, '#7f9a6a') : rock(x, z, s, '#a7a59b'); break;
        case 'volcano': r < 0.8 ? rock(x, z, s * (1 + R() * 1.5), r < 0.4 ? '#2e2626' : '#463634') : glow(x, z, 14); break;
        case 'night': r < 0.4 ? reeds(x, z, s) : r < 0.75 ? tree(x, z, s, '#2f5546', '#3b3229') : bush(x, z, s, '#3d5e4b'); break;
        case 'coral': r < 0.55 ? coral(x, z, s, ['#e58f86', '#e9b07a', '#b08ac8'][Math.floor(R() * 3)]) : rock(x, z, s, '#d4c59c'); break;
        case 'lavender': r < 0.5 ? tree(x, z, s, '#7f9a5e') : rock(x, z, s, '#b9b0a4'); break;
        case 'stars': r < 0.35 ? crystal(x, z, s) : rock(x, z, s * 1.3, '#3a3f66'); break;
        default: rock(x, z, s, '#999');
      }
    }
    // a few lantern lights at night
    if (sc === 'night' || sc === 'stars' || sc === 'volcano') {
      const lt = new THREE.PointLight(sc === 'volcano' ? 0xff8a40 : 0xffe2a8, 1.4, 900, 1.2); lt.position.set(h.cup.x, 120, h.cup.y); S.add(lt);
    }
  }

  // ---------- ambient overlay ----------
  initAmbient() {
    const kind = { blossom: 'petal', forest: 'leaf', snow: 'snow', frozen: 'snow', mountain: 'snow', night: 'firefly', volcano: 'ember', coral: 'bubble', stars: 'sparkle', lavender: 'petal2', lake: 'pollen', desert: 'dust', beach: 'pollen' }[this.world.scenery] || 'pollen';
    const n = { snow: 55, firefly: 22, ember: 26, bubble: 18, sparkle: 36 }[kind] || 20;
    this.ambient = Array.from({ length: n }, () => ({ kind, x: Math.random() * this.W, y: Math.random() * this.H, p: Math.random() * 6.28, s: 0.5 + Math.random() }));
  }
  drawAmbient(dt) {
    const ctx = this.octx; ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); ctx.clearRect(0, 0, this.W, this.H);
    for (const a of this.ambient) {
      const k = a.kind; a.p += dt;
      if (k === 'snow') { a.y += 26 * a.s * dt; a.x += Math.sin(a.p) * 9 * dt; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(a.x, a.y, 1.3 * a.s + 0.4, 0, 7); ctx.fill(); }
      else if (k === 'petal' || k === 'petal2' || k === 'leaf') { a.y += 20 * a.s * dt; a.x += (16 + Math.sin(a.p) * 20) * dt;
        ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.p * 1.3); ctx.fillStyle = k === 'leaf' ? ['#c47a3c', '#b55a32', '#d39b45'][Math.floor(a.s * 3) % 3] : k === 'petal' ? 'rgba(240,200,210,0.9)' : 'rgba(190,170,220,0.9)';
        ctx.beginPath(); ctx.ellipse(0, 0, k === 'leaf' ? 4.5 : 3.5, 1.8, 0, 0, 7); ctx.fill(); ctx.restore(); }
      else if (k === 'firefly' || k === 'sparkle') { a.x += Math.cos(a.p * 0.7) * 10 * dt; a.y += Math.sin(a.p * 0.9) * 8 * dt; const al = 0.25 + 0.6 * Math.abs(Math.sin(a.p * (k === 'sparkle' ? 1.6 : 1.0)));
        const c = k === 'firefly' ? `rgba(225,240,150,${al})` : `rgba(215,225,255,${al})`; ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(a.x, a.y, 1.7 * a.s, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
      else if (k === 'ember') { a.y -= 24 * a.s * dt; a.x += Math.sin(a.p) * 12 * dt; ctx.fillStyle = `rgba(255,${130 + Math.floor(a.s * 60)},60,${0.45 + 0.35 * Math.sin(a.p * 3)})`; ctx.beginPath(); ctx.arc(a.x, a.y, 1.5 * a.s, 0, 7); ctx.fill(); }
      else if (k === 'bubble') { a.y -= 20 * a.s * dt; a.x += Math.sin(a.p * 2) * 7 * dt; ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(a.x, a.y, 2.6 * a.s + 1, 0, 7); ctx.stroke(); }
      else { a.x += (7 + Math.sin(a.p) * 5) * dt; a.y += Math.cos(a.p * 0.8) * 5 * dt; ctx.fillStyle = k === 'dust' ? 'rgba(255,235,205,0.45)' : 'rgba(255,252,225,0.5)'; ctx.beginPath(); ctx.arc(a.x, a.y, 1.2 * a.s, 0, 7); ctx.fill(); }
      if (a.y > this.H + 10) a.y = -10; if (a.y < -10) a.y = this.H + 10; if (a.x > this.W + 10) a.x = -10; if (a.x < -10) a.x = this.W + 10;
    }
  }

  // ---------- effects ----------
  burst(x, y, colors, n = 24, speed = 220) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = speed * (0.3 + Math.random()); this.fx.push({ x, y: 4, z: y, vx: Math.cos(a) * v * 0.7, vy: 120 + Math.random() * speed, vz: Math.sin(a) * v * 0.7, life: 1, c: col(colors[i % colors.length]) }); }
  }
  ring(x, y, c) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: c.includes('170') ? 0xffb060 : 0xffffff, transparent: true }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, -3, y); this.scene.add(m); this.rings.push({ mesh: m, life: 1 });
  }

  // ---------- frame ----------
  draw(sim, aim, dt) {
    if (!this.scene) return;
    const h = this.hole, t = sim.t, b = sim.ball;
    for (const p of this.pools) { const ph = (t * 0.35) % 1; p.rip.scale.setScalar(p.z.r * (0.2 + ph * 0.75)); p.rip.material.opacity = 0.35 * (1 - ph); if (p.lava) p.mat.emissiveIntensity = 1.0 + Math.sin(t * 2) * 0.25; }
    for (const g of this.arrows) { const { z, len } = g.userData; g.children.forEach(a => { const i = a.userData.i, n = g.children.length; const u = ((t * (z.type === 'boost' ? 1.6 : 0.5) + i / n) % 1);
      a.position.x = -len / 2 + u * len; a.position.z = a.userData.lane; a.material.opacity = (z.type === 'boost' ? 0.9 : 0.4) * Math.sin(u * Math.PI); }); }
    for (const o of this.bumpers) { o.b.flash = Math.max(0, (o.b.flash || 0) - dt * 3); o.body.material.emissive.setRGB(o.b.flash * 0.5, o.b.flash * 0.4, o.b.flash * 0.2); o.g.scale.setScalar(1 + o.b.flash * 0.12); }
    for (const o of this.spinners) o.rot.rotation.y = -spinnerAngle(o.s, t);
    for (const o of this.movers) { const p = moverPos(o.m, t); o.mesh.position.x = p.x + o.m.w / 2; o.mesh.position.z = p.y + o.m.h / 2; }
    // flag waves and fades when the ball is close
    const pos = this.cloth.geometry.attributes.position, base = this.clothBase;
    for (let i = 0; i < pos.count; i++) { const u = base[i * 3] / 34; pos.setZ(i, Math.sin(t * 3.2 + u * 4) * 3.2 * u); }
    pos.needsUpdate = true; this.cloth.geometry.computeVertexNormals();
    const near = Math.hypot(b.x - h.cup.x, b.y - h.cup.y) < 80 || sim.sunk;
    for (const m of this.flagMats) m.opacity += ((near ? 0.3 : 1) - m.opacity) * Math.min(1, dt * 6);
    // ball
    this.ball.visible = b.z > 0;
    this.ball.position.set(b.x, BALL_R - (1 - b.z) * 22, b.y);
    if (b.moving) { const sp = Math.hypot(b.vx, b.vy); if (sp > 1) { const ax = new THREE.Vector3(b.vy, 0, -b.vx).normalize(); this.ball.rotateOnWorldAxis(ax, -sp * dt / BALL_R); } }
    const idle = !b.moving && !sim.sunk && !(aim && aim.active);
    this.idleRing.visible = idle && !!aim; this.idleRing.position.set(b.x, 0.8, b.y);
    const pulse = (Math.sin(t * 3) + 1) / 2; this.idleRing.scale.setScalar(1 + pulse * 0.25); this.idleRing.material.opacity = 0.25 + pulse * 0.3;
    // aim guide
    const aiming = aim && aim.active && aim.power > 0.03;
    this.powerRing.visible = this.powerBg.visible = !!aiming;
    if (aiming) {
      const c = aim.power < 0.5 ? 0xffffff : aim.power < 0.85 ? col(this.world.accent).getHex() : 0xe0735a;
      this.dotMat.color.setHex(c); this.powerRing.material.color.setHex(c);
      const len = 30 + aim.power * 260, d = new THREE.Object3D(); let n = 0;
      for (let s = 20; s < len && n < 24; s += 15) { const f = 1 - s / len * 0.6; d.position.set(b.x + Math.cos(aim.angle) * s, 1, b.y + Math.sin(aim.angle) * s); d.scale.setScalar(f); d.updateMatrix(); this.dots.setMatrixAt(n++, d.matrix); }
      this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true; this.dotMat.opacity = 0.95;
      this.powerBg.position.set(b.x, 1, b.y); this.powerRing.position.set(b.x, 1.2, b.y);
      if (Math.abs(aim.power - this._lastPower) > 0.01) { this.powerRing.geometry.dispose(); this.powerRing.geometry = new THREE.RingGeometry(20, 23.5, 48, 1, Math.PI / 2, -aim.power * Math.PI * 2); this._lastPower = aim.power; }
    } else this.dots.count = 0;
    // particles
    const P = this.pGeo.attributes.position, C = this.pGeo.attributes.color; let n = 0;
    this.fx = this.fx.filter(p => (p.life -= dt * 0.9) > 0);
    for (const p of this.fx) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 520 * dt; if (p.y < 1) { p.y = 1; p.vy *= -0.3; p.vx *= 0.7; p.vz *= 0.7; }
      if (n < 240) { P.setXYZ(n, p.x, p.y, p.z); C.setXYZ(n, p.c.r * p.life + (1 - p.life) * 0.9, p.c.g * p.life + (1 - p.life) * 0.9, p.c.b * p.life + (1 - p.life) * 0.9); n++; } }
    this.pGeo.setDrawRange(0, n); P.needsUpdate = true; C.needsUpdate = true;
    this.rings = this.rings.filter(r => { r.life -= dt * 1.5; if (r.life <= 0) { this.scene.remove(r.mesh); r.mesh.geometry.dispose(); return false; } r.mesh.scale.setScalar(8 + (1 - r.life) * 50); r.mesh.material.opacity = r.life * 0.8; return true; });
    if (this.follow) {
      const want = this.focusFor(b.x, b.y), k = Math.min(1, dt * (b.moving ? 3.2 : 2));
      this.focus.a += (want.a - this.focus.a) * k; this.focus.b += (want.b - this.focus.b) * k; this.place(this.focus);
    }
    this.gl.render(this.scene, this.cam);
    this.drawAmbient(dt);
  }
}
