// Platform detection + monetization adapters.
//
//  iOS / Android  : the app is FREE to download, full game for 3 days, then a one-time
//                   non-consumable in-app purchase ("full_game") unlocks it forever.
//                   Uses cordova-plugin-purchase (CdvPurchase), which works inside Capacitor.
//  Steam          : the game is a normal PAID app. No timer inside the build; Steam's own
//                   refund window / an optional separate free "Demo" app play the trial role.
//  Web (browser)  : same trial rules as mobile, with a stub store (for testing).
import { store as save, save as persist } from './storage.js';

export const PRODUCT_ID = 'com.mellowputt.game.fullgame';   // create this exact id in App Store Connect + Play Console
export const TRIAL_ID = 'com.mellowputt.game.trial3day';  // iOS only: FREE (price tier 0) non-consumable named "3-Day Trial" (App Review guideline 3.1.1)
export const TRIAL_MS = 3 * 24 * 60 * 60 * 1000;

export function platform() {
  if (window.mellowDesktop?.isSteam) return 'steam';
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.()) return cap.getPlatform(); // 'ios' | 'android'
  return 'web';
}
export const usesTrial = () => platform() !== 'steam';

// ---------- trial ----------
export function trialState() {
  const s = save(), now = Date.now();
  if (!usesTrial() || s.unlocked) return { active: false, expired: false, unlocked: true, leftMs: 0 };
  // iOS: the trial starts when the player "buys" the free 3-Day Trial item (Apple's required pattern).
  if (!s.firstLaunch && platform() === 'ios') return { active: false, expired: false, unlocked: false, needsStart: true, leftMs: TRIAL_MS };
  if (!s.firstLaunch) { s.firstLaunch = now; s.lastSeen = now; persist(); }
  // clock-rollback guard: never let "now" go behind the latest time we've seen
  const eff = Math.max(now, s.lastSeen || now);
  if (now > (s.lastSeen || 0)) { s.lastSeen = now; persist(); }
  const leftMs = s.firstLaunch + TRIAL_MS - eff;
  return { active: leftMs > 0, expired: leftMs <= 0, unlocked: false, leftMs: Math.max(0, leftMs) };
}

// ---------- store ----------
let priceLabel = '';
let onUnlocked = () => {};

export async function initStore(cb) {
  onUnlocked = cb;
  const P = platform();
  const Cdv = window.CdvPurchase;
  if ((P === 'ios' || P === 'android') && Cdv) {
    const { store, ProductType, Platform } = Cdv;
    const plat = P === 'ios' ? Platform.APPLE_APPSTORE : Platform.GOOGLE_PLAY;
    const products = [{ id: PRODUCT_ID, type: ProductType.NON_CONSUMABLE, platform: plat }];
    if (P === 'ios') products.push({ id: TRIAL_ID, type: ProductType.NON_CONSUMABLE, platform: plat });
    store.register(products);
    store.when()
      .approved(tx => tx.verify())
      .verified(r => r.finish())
      .finished(tx => {
        const ids = tx.products.map(p => p.id);
        if (ids.includes(PRODUCT_ID)) grant();
        if (ids.includes(TRIAL_ID)) startTrialAt(tx.purchaseDate ? +new Date(tx.purchaseDate) : Date.now());
      })
      .productUpdated(p => { if (p.id === PRODUCT_ID) priceLabel = p.pricing?.price || ''; });
    await store.initialize([plat]);
    const p = store.get(PRODUCT_ID, plat);
    if (p?.owned) grant(true);
    // trial already taken on this Apple ID (e.g. after reinstall): reuse its original start date
    const tr = P === 'ios' && store.findInLocalReceipts?.(store.get(TRIAL_ID, plat));
    if (tr) startTrialAt(tr.purchaseDate ? +new Date(tr.purchaseDate) : Date.now());
    window.__cdv = { store, plat };
  } else if (P === 'web') {
    priceLabel = '$3.99';
  }
}
let onTrialStarted = () => {};
export const setTrialListener = (cb) => { onTrialStarted = cb; };
function startTrialAt(ts) { const s = save(); if (!s.firstLaunch || ts < s.firstLaunch) { s.firstLaunch = ts; s.lastSeen = Math.max(s.lastSeen || 0, Date.now()); persist(); onTrialStarted(); } }
export async function startTrial() {
  if (window.__cdv) {
    const { store, plat } = window.__cdv;
    const offer = store.get(TRIAL_ID, plat)?.getOffer();
    if (!offer) return 'unavailable';
    const err = await offer.order();
    return err ? 'error' : 'pending';
  }
  startTrialAt(Date.now()); return 'ok';
}
function grant(silent) { const s = save(); if (!s.unlocked) { s.unlocked = true; persist(); onUnlocked(silent); } }
export const price = () => priceLabel;

export async function buy() {
  const P = platform();
  if (window.__cdv) {
    const { store, plat } = window.__cdv;
    const offer = store.get(PRODUCT_ID, plat)?.getOffer();
    if (!offer) return 'unavailable';
    const err = await offer.order();
    return err ? 'error' : 'pending';
  }
  if (P === 'web') { // test stub: simulate a successful purchase
    grant(); return 'ok';
  }
  return 'unavailable';
}
export async function restore() {
  if (window.__cdv) {
    await window.__cdv.store.restorePurchases();
    const p = window.__cdv.store.get(PRODUCT_ID, window.__cdv.plat);
    if (p?.owned) { grant(); return 'restored'; }
    return 'none';
  }
  return save().unlocked ? 'restored' : 'none';
}

// ---------- misc ----------
export function haptic(ms = 12) {
  if (!save().haptics) return;
  const H = window.Capacitor?.Plugins?.Haptics;
  if (H) { H.impact({ style: ms > 20 ? 'MEDIUM' : 'LIGHT' }).catch(() => {}); return; }
  if (navigator.vibrate) navigator.vibrate(ms);
}
export const LINKS = {
  privacy: 'https://meltembkr-arslan.github.io/mellow-putt/privacy.html',
  terms: 'https://meltembkr-arslan.github.io/mellow-putt/terms.html',
  support: 'https://meltembkr-arslan.github.io/mellow-putt/support.html',
};
export function openLink(which, lang) {
  const url = LINKS[which] + (lang === 'tr' ? '#tr' : '');
  const B = window.Capacitor?.Plugins?.Browser;
  if (B) B.open({ url }); else if (window.mellowDesktop) window.mellowDesktop.openExternal(url); else window.open(url, '_blank');
}
