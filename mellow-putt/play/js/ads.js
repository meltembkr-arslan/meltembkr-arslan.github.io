// AdMob (iOS + Android only) via @capacitor-community/admob.
// Currently uses GOOGLE'S OFFICIAL TEST IDs. Before release, replace the IDs below
// (and the App IDs in android/app/src/main/AndroidManifest.xml and ios/App/App/Info.plist)
// with your own from https://apps.admob.com.
//  - Interstitial: shown between holes (every 3rd finished hole, at most once per 2 minutes).
//  - Rewarded: "Skip hole" — watch a short video to skip a hole you are stuck on.
//  - Buying the full game removes interstitials. Steam and web builds never show ads.
import { platform } from './platform.js';
import { store as save } from './storage.js';

export const TESTING = true;
const IDS = {
  android: { interstitial: 'ca-app-pub-3940256099942544/1033173712', rewarded: 'ca-app-pub-3940256099942544/5224354917' },
  ios:     { interstitial: 'ca-app-pub-3940256099942544/4411468910', rewarded: 'ca-app-pub-3940256099942544/1712485313' },
};
const INTERSTITIAL_EVERY = 3, INTERSTITIAL_GAP_MS = 120000;

const A = () => window.Capacitor?.Plugins?.AdMob;
let privacyRequired = false;
export const adPrivacyAvailable = () => privacyRequired;
export async function showAdPrivacy() { try { await A().showPrivacyOptionsForm(); } catch {} }
let ready = false, holesSince = 0, lastShown = 0, rewardedLoaded = false, interLoaded = false;
const ids = () => IDS[platform()];
export const adsSupported = () => !!ids();

let onReadyCb = null;
export async function initAds(cb) {
  onReadyCb = cb;
  if (!adsSupported() || !A()) return;
  try {
    const ad = A();
    if (platform() === 'ios') {
      const t = await ad.trackingAuthorizationStatus();
      if (t.status === 'notDetermined') await ad.requestTrackingAuthorization();
    }
    await ad.initialize({ initializeForTesting: TESTING });
    try { // GDPR / UK consent (Google UMP). Only shows where required.
      const c = await ad.requestConsentInfo();
      if (c.isConsentFormAvailable && c.status === 'REQUIRED') await ad.showConsentForm();
      const c2 = await ad.requestConsentInfo().catch(() => c);
      privacyRequired = c2.privacyOptionsRequirementStatus === 'REQUIRED';
    } catch {}
    ready = true; preload(); onReadyCb && onReadyCb();
  } catch (e) { console.warn('AdMob init failed', e); }
}
async function preload() {
  if (!ready) return;
  const ad = A();
  if (!interLoaded && !save().unlocked) ad.prepareInterstitial({ adId: ids().interstitial, isTesting: TESTING }).then(() => interLoaded = true).catch(() => {});
  if (!rewardedLoaded) ad.prepareRewardVideoAd({ adId: ids().rewarded, isTesting: TESTING }).then(() => rewardedLoaded = true).catch(() => {});
}

// Call when a hole is finished; resolves after the ad (if any) is closed.
export async function maybeInterstitial() {
  if (!ready || save().unlocked) return;
  holesSince++;
  if (holesSince < INTERSTITIAL_EVERY || Date.now() - lastShown < INTERSTITIAL_GAP_MS || !interLoaded) return;
  try { await A().showInterstitial(); holesSince = 0; lastShown = Date.now(); } catch {}
  interLoaded = false; preload();
}

// Rewarded video. Resolves true if the player earned the reward.
export async function showRewarded() {
  if (!adsSupported()) return 'web';                 // web/Steam: no ads, reward is free (testing only)
  if (!ready || !rewardedLoaded) { preload(); return false; }
  try { const r = await A().showRewardVideoAd(); rewardedLoaded = false; preload(); return !!r; }
  catch { rewardedLoaded = false; preload(); return false; }
}
