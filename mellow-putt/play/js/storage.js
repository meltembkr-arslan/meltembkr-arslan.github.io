// Save data. Uses Capacitor Preferences on iOS/Android (native storage, survives WebView cache
// clears) and localStorage on Steam/web. Everything is kept on the device only.
const KEY = 'mellowputt.save.v1';
const Prefs = () => window.Capacitor?.Plugins?.Preferences;

const DEFAULT = {
  lang: null,            // null = never chosen -> English
  music: true, sfx: true, musicVol: 0.7, sfxVol: 0.8, haptics: true,
  best: {},              // holeIndex -> best strokes
  stars: {},             // holeIndex -> 0..3
  current: { w: 0, h: 0 },
  firstLaunch: null, lastSeen: null, unlocked: false,
};

let data = structuredClone(DEFAULT);

export async function load() {
  let raw = null;
  try { if (Prefs()) raw = (await Prefs().get({ key: KEY })).value; } catch {}
  if (!raw) { try { raw = localStorage.getItem(KEY); } catch {} }
  if (raw) { try { data = { ...structuredClone(DEFAULT), ...JSON.parse(raw) }; } catch {} }
  return data;
}
export function save() {
  const raw = JSON.stringify(data);
  try { localStorage.setItem(KEY, raw); } catch {}
  try { Prefs()?.set({ key: KEY, value: raw }); } catch {}
}
export const store = () => data;
