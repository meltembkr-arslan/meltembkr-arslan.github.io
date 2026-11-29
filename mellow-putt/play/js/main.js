import { t, setLang, getLang, applyI18n, LANGS } from './i18n.js';
import { WORLDS, HOLES_PER_WORLD, TOTAL_HOLES, holeIndex } from './worlds.js';
import { buildHole, toLandscape } from './levels.js';
import { createSim, step, shoot } from './physics.js';
import { Renderer3D } from './render3d.js';
import { audio } from './audio.js';
import { load, save, store } from './storage.js';
import { initAds, maybeInterstitial, showRewarded, adPrivacyAvailable, showAdPrivacy } from './ads.js';
import { platform, usesTrial, trialState, initStore, buy, restore, price, haptic, openLink, startTrial, setTrialListener } from './platform.js';

const VERSION = '1.0.0';
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const canvas = $('#game');
const renderer = new Renderer3D(canvas);

let S;                      // save data
let screen = 'splash';
let hole = null, sim = null, strokes = 0, wi = 0, hi = 0, landscape = false;
let aim = { active: false, angle: 0, power: 0, sx: 0, sy: 0 };
let yaw = Math.PI / 4;
let completeTimer = 0, lastT = performance.now();
const holeCache = new Map();

// ---------------------------------------------------------------- boot
async function boot() {
  S = await load();
  setLang(S.lang || 'en');      // first launch is always English
  applyI18n(); refreshToggles();
  $('#version').textContent = `Mellow Putt v${VERSION} · ${platform()}`;
  audio.sfxOn = S.sfx !== false; audio.init(); audio.musicOn = S.music; audio.musicVol = S.musicVol; audio.setSfxVol(S.sfxVol);
  wi = S.current.w; hi = S.current.h;
  audio.setWorld(WORLDS[wi]);
  audio.startMusic();            // native builds allow autoplay; on the web it starts on the first tap
  loadHole(wi, hi);
  trialState();
  initStore((silent) => { if (!silent) toast(t('purchased')); closeOverlay('paywall'); refreshMenu(); }).catch(() => {});
  initAds(() => { $('#btn-adprivacy').style.display = adPrivacyAvailable() ? '' : 'none'; });
  $('#btn-adprivacy').onclick = showAdPrivacy;
  $('#price').textContent = '';
  requestAnimationFrame(loop);
  setTimeout(() => { if (audio.running && screen === 'splash') goMenu(); }, 1700);
  window.Capacitor?.Plugins?.SplashScreen?.hide?.();
  window.Capacitor?.Plugins?.App?.addListener?.('backButton', onBack);
}

// ---------------------------------------------------------------- screens
function showScreen(id) { $$('.screen').forEach(s => s.classList.toggle('active', s.id === id)); $('#hud').classList.toggle('active', id === 'game'); screen = id; }
function goMenu() { audio.resume(); audio.startMusic(); closeAll(); showScreen('menu'); refreshMenu(); }
function goGame() { showScreen('game'); }
function openOverlay(id) { $('#' + id).classList.add('active'); audio.click(); }
function closeOverlay(id) { $('#' + id).classList.remove('active'); }
function closeAll() { $$('.overlay').forEach(o => o.classList.remove('active')); }
const overlayOpen = () => !!document.querySelector('.overlay.active');

function refreshMenu() {
  $('#play-sub').textContent = t('continueAt', { w: wi + 1, h: hi + 1 });
  const total = Object.values(S.stars).reduce((a, b) => a + b, 0);
  $('#star-total').textContent = t('starsTotal', { n: total, m: TOTAL_HOLES * 3 });
  const ts = trialState(), chip = $('#trial-chip');
  if (usesTrial() && ts.active) {
    const hrs = Math.ceil(ts.leftMs / 3600000), days = Math.ceil(ts.leftMs / 86400000);
    chip.textContent = t('trialLeft', { d: hrs < 24 ? t('trialHours', { n: hrs }) : days === 1 ? t('trialDay') : t('trialDays', { n: days }) });
    chip.classList.add('show');
  } else if (usesTrial() && ts.expired) { chip.textContent = t('trialOverTitle'); chip.classList.add('show'); }
  else chip.classList.remove('show');
  $('#price').textContent = price();
}
function refreshToggles() {
  $$('.lang-label').forEach(e => e.textContent = getLang().toUpperCase());
  const on = S ? S.music : true;
  $$('.music-btn').forEach(b => {
    b.classList.toggle('off', !on);
    b.innerHTML = on
      ? '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linejoin="round"/><circle cx="6" cy="18" r="3" fill="currentColor"/><circle cx="17" cy="16" r="3" fill="currentColor"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linejoin="round"/><circle cx="6" cy="18" r="3" fill="currentColor"/><circle cx="17" cy="16" r="3" fill="currentColor"/><path d="M3 3l18 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
    b.setAttribute('aria-pressed', String(on));
  });
  const sOn = S ? S.sfx !== false : true;
  $$('.sfx-btn').forEach(b => {
    b.classList.toggle('off', !sOn); b.setAttribute('aria-pressed', String(sOn));
    b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>' + (sOn
      ? '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>'
      : '<path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>') + '</svg>';
  });
  $$('#seg-lang button').forEach(b => b.classList.toggle('on', b.dataset.lang === getLang()));
}
function refreshHud() {
  $('#lc-world').textContent = `${t('world')} ${wi + 1} · ${WORLDS[wi].name[getLang()]}`;
  $('#lc-hole').textContent = `${t('hole')} ${hi + 1}/${HOLES_PER_WORLD}`;
  $('#hud-strokes').textContent = strokes;
  $('#hud-par').textContent = hole.par;
  $('#skip-chip').classList.toggle('show', strokes >= hole.par + 3 && !(sim && sim.sunk));
}
let toastTimer;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1800); }

// ---------------------------------------------------------------- progression
const done = (w, h) => (S.stars[holeIndex(w, h)] || 0) > 0;
function isHoleUnlocked(w, h) {
  const i = holeIndex(w, h);
  if (i === 0) return true;
  const pw = Math.floor((i - 1) / HOLES_PER_WORLD), ph = (i - 1) % HOLES_PER_WORLD;
  return done(pw, ph) || done(w, h);
}
const isWorldUnlocked = (w) => isHoleUnlocked(w, 0);
function canPlay() {
  const ts = trialState();
  if (ts.needsStart) { $('#price2').textContent = price(); openOverlay('trialstart'); return false; }
  if (ts.expired && !ts.unlocked) { $('#price').textContent = price(); openOverlay('paywall'); return false; }
  return true;
}

function getHole(w, h, land) {
  const k = `${w}-${h}-${land}`;
  if (!holeCache.has(k)) { const base = buildHole(w, h); holeCache.set(k, land ? toLandscape(base) : base); }
  // fresh copy of mutable bits (bumper flash) is fine to share
  return holeCache.get(k);
}
function loadHole(w, h) {
  const worldChanged = w !== wi || !hole;
  wi = w; hi = h;
  renderer.topInset = window.innerWidth > window.innerHeight * 1.1 ? 116 : 128;
  const v = renderer.bestView(getHole(w, h, false), getHole(w, h, true));
  landscape = v.land; yaw = v.yaw;
  hole = getHole(w, h, landscape);
  sim = createSim(hole); strokes = 0; completeTimer = 0;
  renderer.resize(); renderer.setHole(hole, WORLDS[w], yaw);
  if (worldChanged) audio.setWorld(WORLDS[w]);
  refreshHud();
}
function startHole(w, h) {
  if (!isHoleUnlocked(w, h)) { toast(t('holeLocked')); return; }
  if (!canPlay()) return;
  closeAll();
  S.current = { w, h }; save();
  loadHole(w, h); goGame(); audio.startMusic();
}
function restartHole() { if (!canPlay()) return; closeAll(); loadHole(wi, hi); if (screen !== 'game') goGame(); }

function starsFor(s, par) { return s <= par ? 3 : s <= par + 2 ? 2 : 1; }
function onComplete() {
  const idx = holeIndex(wi, hi), st = starsFor(strokes, hole.par);
  S.stars[idx] = Math.max(S.stars[idx] || 0, st);
  S.best[idx] = Math.min(S.best[idx] || 99, strokes);
  const last = wi === WORLDS.length - 1 && hi === HOLES_PER_WORLD - 1;
  const nxt = hi + 1 < HOLES_PER_WORLD ? { w: wi, h: hi + 1 } : last ? { w: wi, h: hi } : { w: wi + 1, h: 0 };
  S.current = nxt; save();
  const diff = strokes - hole.par;
  const title = strokes === 1 ? t('holeInOne') : diff <= -2 ? t('eagle') : diff === -1 ? t('birdie') : diff === 0 ? t('parDone') : diff === 1 ? t('bogey') : t('finished');
  $('#cmp-kicker').textContent = hi === HOLES_PER_WORLD - 1 ? t('worldComplete') : `${t('hole')} ${hi + 1}`;
  $('#cmp-title').textContent = title;
  $('#cmp-detail').textContent = last ? t('allDone') : t('strokesOf', { s: strokes, p: hole.par });
  $('#btn-next').textContent = hi === HOLES_PER_WORLD - 1 && !last ? t('nextWorld') : t('nextHole');
  $('#btn-next').style.display = last ? 'none' : '';
  const stars = $$('#cmp-stars i'); stars.forEach(s => s.classList.remove('on'));
  openOverlay('complete');
  stars.forEach((s, i) => { if (i < st) setTimeout(() => { s.classList.add('on'); audio.star(i); }, 250 + i * 160); });
}

// ---------------------------------------------------------------- level map
function buildLevelMap() {
  const list = $('#world-list'); list.innerHTML = '';
  WORLDS.forEach((w, wIdx) => {
    const unlocked = isWorldUnlocked(wIdx);
    let stars = 0; for (let h = 0; h < HOLES_PER_WORLD; h++) stars += S.stars[holeIndex(wIdx, h)] || 0;
    const card = document.createElement('div');
    card.className = 'world-card' + (unlocked ? '' : ' locked');
    card.style.backgroundImage = `linear-gradient(120deg, ${w.ground}, ${w.grass[0]} 55%, ${w.sky[0]})`;
    const prevName = wIdx > 0 ? WORLDS[wIdx - 1].name[getLang()] : '';
    card.innerHTML = `<div class="wc-head"><div><div class="wc-num">${t('world')} ${wIdx + 1}</div><div class="wc-title">${w.name[getLang()]}</div>
      ${unlocked ? '' : `<div class="wc-lock">${t('worldLocked', { name: prevName })}</div>`}</div><div class="wc-stars">★ ${stars}/${HOLES_PER_WORLD * 3}</div></div><div class="holes"></div>`;
    const grid = card.querySelector('.holes');
    for (let h = 0; h < HOLES_PER_WORLD; h++) {
      const b = document.createElement('button'), ok = isHoleUnlocked(wIdx, h), st = S.stars[holeIndex(wIdx, h)] || 0;
      b.className = 'hole' + (ok ? '' : ' locked') + (wIdx === wi && h === hi && screen === 'game' ? ' current' : '');
      b.innerHTML = `<span>${h + 1}</span>${st ? `<small style="--p:${Math.round(st / 3 * 100)}%"></small>` : ''}`;
      b.setAttribute('aria-label', `${t('world')} ${wIdx + 1} ${t('hole')} ${h + 1}`);
      b.onclick = () => ok ? startHole(wIdx, h) : (toast(t(h === 0 ? 'worldLocked' : 'holeLocked', { name: prevName })), audio.click());
      grid.appendChild(b);
    }
    list.appendChild(card);
  });
  setTimeout(() => list.children[wi]?.scrollIntoView({ block: 'center' }), 30);
}
function openLevelMap() { buildLevelMap(); openOverlay('levelmap'); }

// ---------------------------------------------------------------- toggles
function toggleLang() {
  const i = LANGS.indexOf(getLang()); setLangTo(LANGS[(i + 1) % LANGS.length]);
}
function setLangTo(l) {
  setLang(l); S.lang = l; save(); applyI18n(); refreshToggles(); refreshHud(); refreshMenu();
  if ($('#levelmap').classList.contains('active')) buildLevelMap();
  audio.click();
}
function toggleSfx() { S.sfx = S.sfx === false; save(); audio.setSfxOn(S.sfx); refreshToggles(); if (S.sfx) audio.click(); }
function toggleMusic() { S.music = !S.music; save(); audio.setMusicOn(S.music); refreshToggles(); }

// ---------------------------------------------------------------- input
function canAim() { return screen === 'game' && !overlayOpen() && !sim.ball.moving && !sim.sunk; }
canvas.addEventListener('pointerdown', (e) => {
  if (!canAim()) return;
  aim = { active: true, angle: 0, power: 0, sx: e.clientX, sy: e.clientY, id: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!aim.active || e.pointerId !== aim.id) return;
  const dx = aim.sx - e.clientX, dy = aim.sy - e.clientY, len = Math.hypot(dx, dy);
  const g0 = renderer.screenToGround(aim.sx, aim.sy), g1 = renderer.screenToGround(e.clientX, e.clientY);
  const maxDrag = Math.min(window.innerWidth, window.innerHeight) * 0.36;
  const np = Math.min(1, len / maxDrag);
  if (Math.floor(np * 10) !== Math.floor(aim.power * 10) && np > 0.05) haptic(4);
  aim.power = np; if (len > 4 && g0 && g1) aim.angle = Math.atan2(g0.y - g1.y, g0.x - g1.x);
});
const release = (e) => {
  if (!aim.active || e.pointerId !== aim.id) return;
  aim.active = false;
  if (aim.power > 0.05 && canAim()) {
    shoot(sim, aim.angle, Math.pow(aim.power, 1.15));
    strokes++; refreshHud(); audio.putt(aim.power); haptic(aim.power > 0.6 ? 30 : 15);
  }
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', (e) => { if (e.pointerId === aim.id) aim.active = false; });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') onBack();
  else if (e.key === 'm' || e.key === 'M') toggleMusic();
  else if (e.key === 's' || e.key === 'S') toggleSfx();
  else if ((e.key === 'r' || e.key === 'R') && screen === 'game') restartHole();
  else if (e.key === 'l' || e.key === 'L') openLevelMap();
});
function onBack() {
  const open = document.querySelector('.overlay.active');
  if (open) { open.classList.remove('active'); return; }
  if (screen === 'game') openOverlay('pause'); else if (screen === 'menu') window.Capacitor?.Plugins?.App?.minimizeApp?.();
}

// UI wiring
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action],[data-close],[data-link],[data-lang]');
  if (!el) return;
  if (el.dataset.close !== undefined) { el.closest('.overlay').classList.remove('active'); audio.click(); }
  const a = el.dataset.action;
  if (a === 'lang') toggleLang();
  else if (a === 'music') toggleMusic();
  else if (a === 'sfx') toggleSfx();
  else if (a === 'pause') openOverlay('pause');
  else if (a === 'restart') restartHole();
  if (el.dataset.link) { e.preventDefault(); openLink(el.dataset.link, getLang()); }
  if (el.dataset.lang) setLangTo(el.dataset.lang);
});
const startFromSplash = () => { if (screen === 'splash') { audio.resume(); audio.startMusic(); goMenu(); } };
$('#btn-start').onclick = startFromSplash;
$('#splash').addEventListener('pointerup', startFromSplash);
$('#btn-play').onclick = () => startHole(S.current.w, S.current.h);
$('#btn-levels').onclick = openLevelMap;
$('#level-chip').onclick = openLevelMap;
$('#btn-pause-levels').onclick = () => { closeOverlay('pause'); openLevelMap(); };
$('#btn-cmp-levels').onclick = () => { closeOverlay('complete'); openLevelMap(); };
$('#btn-settings').onclick = openSettings;
$('#btn-pause-settings').onclick = () => { closeOverlay('pause'); openSettings(); };
$('#btn-quit').onclick = goMenu;
$('#btn-next').onclick = async () => { closeOverlay('complete'); await maybeInterstitial(); startHole(S.current.w, S.current.h); };
async function skipHole() {
  const r = await showRewarded();
  if (!r) { toast(t('adNotReady')); return; }
  const idx = holeIndex(wi, hi);
  S.stars[idx] = Math.max(S.stars[idx] || 0, 1);
  const last = wi === WORLDS.length - 1 && hi === HOLES_PER_WORLD - 1;
  S.current = hi + 1 < HOLES_PER_WORLD ? { w: wi, h: hi + 1 } : last ? { w: wi, h: hi } : { w: wi + 1, h: 0 };
  save(); closeAll(); toast(t('holeSkipped'));
  startHole(S.current.w, S.current.h);
}
$('#btn-skip').onclick = skipHole;
$('#skip-chip').onclick = skipHole;
$('#btn-buy').onclick = async () => { const r = await buy(); if (r === 'unavailable' || r === 'error') toast(t('storeUnavailable')); };
const doRestore = async () => { const r = await restore(); toast(t(r === 'restored' ? 'restored' : 'nothingToRestore')); if (r === 'restored') { closeOverlay('paywall'); closeOverlay('trialstart'); refreshMenu(); } };
$('#btn-trial').onclick = async () => { const r = await startTrial(); if (r === 'unavailable' || r === 'error') toast(t('storeUnavailable')); };
$('#btn-buy2').onclick = $('#btn-buy').onclick;
$('#btn-restore3').onclick = async () => { await doRestore(); };
setTrialListener(() => { closeOverlay('trialstart'); refreshMenu(); toast(t('trialStarted')); });
$('#btn-restore').onclick = doRestore; $('#btn-restore2').onclick = doRestore;
$('#btn-restore').style.display = usesTrial() ? '' : 'none';
function openSettings() {
  $('#vol-music').value = Math.round(S.musicVol * 100); $('#vol-sfx').value = Math.round(S.sfxVol * 100); $('#chk-haptic').checked = S.haptics;
  refreshToggles(); openOverlay('settings');
}
$('#vol-music').oninput = (e) => { S.musicVol = e.target.value / 100; audio.setMusicVol(S.musicVol); save(); };
$('#vol-sfx').oninput = (e) => { S.sfxVol = e.target.value / 100; audio.setSfxVol(S.sfxVol); save(); };
$('#vol-sfx').onchange = () => audio.wall(500);
$('#chk-haptic').onchange = (e) => { S.haptics = e.target.checked; save(); };

window.addEventListener('resize', () => {
  if (!hole) return;
  renderer.topInset = window.innerWidth > window.innerHeight * 1.1 ? 116 : 128;
  renderer.resize();
  if (sim.ball.moving) { renderer.fit(); return; }
  const v = renderer.bestView(getHole(wi, hi, false), getHole(wi, hi, true));
  if (v.land !== landscape) {
    const b = { x: sim.ball.x, y: sim.ball.y }, keep = strokes, last = sim.lastRest, t0 = sim.t;
    hole = getHole(wi, hi, v.land); landscape = v.land;
    sim = createSim(hole); sim.ball.x = b.y; sim.ball.y = b.x; sim.lastRest = { x: last.y, y: last.x }; strokes = keep; sim.t = t0;
  }
  yaw = v.yaw; renderer.setHole(hole, WORLDS[wi], yaw);
});

// ---------------------------------------------------------------- loop
function loop(now) {
  const dt = Math.min(1 / 30, (now - lastT) / 1000); lastT = now;
  if (sim) {
    if (screen === 'game' && !overlayOpen()) step(sim, dt); else if (screen !== 'game') sim.t += dt;
    for (const ev of sim.events) {
      if (ev.type === 'wall') audio.wall(ev.v);
      else if (ev.type === 'bumper') { audio.bumper(); haptic(10); }
      else if (ev.type === 'boost') audio.boost();
      else if (ev.type === 'lip') audio.wall(300);
      else if (ev.type === 'hazard') {
        const lava = ev.kind === 'lava'; audio.splash(lava); haptic(40);
        renderer.ring(ev.x, ev.y, lava ? 'rgba(255,170,80,A)' : 'rgba(255,255,255,A)');
        renderer.burst(ev.x, ev.y, lava ? ['#ffb35c', '#ff6a3a'] : ['#bfe9ff', '#ffffff'], 18, 160);
        strokes++; refreshHud(); toast(t(lava ? 'lava' : 'splash'));
      } else if (ev.type === 'sink') {
        audio.sink(); haptic(30); completeTimer = 0.9; $('#skip-chip').classList.remove('show');
        renderer.burst(hole.cup.x, hole.cup.y, strokes === 1 ? ['#ffd97a', '#ff8fb1', '#8fd6ff', '#b4f08c', '#ffffff'] : ['#ffffff', WORLDS[wi].accent], strokes === 1 ? 70 : 28, strokes === 1 ? 360 : 200);
      }
    }
    sim.events.length = 0;
    if (completeTimer > 0 && (completeTimer -= dt) <= 0) onComplete();
    renderer.draw(sim, screen === 'game' ? aim : null, dt);
  }
  requestAnimationFrame(loop);
}

boot();
// test hooks (used by the automated screenshot script only)
window.__mp = { renderer, startHole, get sim() { return sim; }, get hole() { return hole; }, shoot: (a, p) => { shoot(sim, a, p); strokes++; refreshHud(); }, S: () => S, openLevelMap, goMenu };
