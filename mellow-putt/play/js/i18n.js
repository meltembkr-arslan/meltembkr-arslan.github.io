// English is the default language at first launch. Turkish is fully supported.
// To add a language: copy the `en` block, translate, and add the code to LANGS.
export const LANGS = ['en', 'tr'];

const STR = {
  en: {
    tagline: 'A calm mini golf journey',
    tapToStart: 'Tap to begin',
    play: 'Play', continueAt: 'World {w} · Hole {h}',
    levels: 'Levels', settings: 'Settings', mainMenu: 'Main menu',
    strokes: 'Strokes', par: 'Par', world: 'World', hole: 'Hole',
    allLevels: 'Worlds & holes', paused: 'Paused', resume: 'Resume', restart: 'Restart', retry: 'Retry',
    language: 'Language', music: 'Music', sfx: 'Sound effects', vibration: 'Vibration',
    privacy: 'Privacy', terms: 'Terms', support: 'Support', restore: 'Restore purchase',
    nextHole: 'Next hole', nextWorld: 'Next world', holeInOne: 'Hole in one!',
    eagle: 'Eagle!', birdie: 'Birdie!', parDone: 'Par', bogey: 'Bogey', finished: 'Finished',
    strokesOf: '{s} strokes · par {p}',
    holeLocked: 'Finish the previous hole to unlock',
    worldLocked: 'Finish {name} to unlock',
    worldComplete: 'World complete!',
    allDone: 'You finished every course. Thank you for playing!',
    splash: 'Splash! +1 stroke', lava: 'Too hot! +1 stroke',
    trialLeft: 'Free trial: {d} left', trialDays: '{n} days', trialDay: '1 day', trialHours: '{n} hours',
    fullVersion: 'Full version',
    trialOverTitle: 'Your free trial has ended',
    trialOverBody: 'We hope you enjoyed the first three days. Unlock the full game once to keep playing forever.',
    perk1: '12 worlds, twelve 18-hole courses, 216 holes', perk2: 'Original relaxing soundtrack', perk3: 'One-time purchase. Removes ads. No subscriptions.',
    adPrivacy: 'Ad privacy options', skipHole: 'Skip hole', skipSub: 'Watch a short video', adNotReady: 'The video is not ready yet. Please try again in a moment.', holeSkipped: 'Hole skipped',
    unlock: 'Unlock full game', notNow: 'Not now',
    purchased: 'Thank you! The full game is unlocked.', restored: 'Purchase restored.', nothingToRestore: 'No previous purchase found.',
    storeUnavailable: 'Store is not available right now. Please try again later.',
    starsTotal: '★ {n} / {m}',
    trialStartTitle: 'Play free for 3 days', trialStartBody: 'Start your free 3-day trial to play every world. No payment needed, nothing renews automatically.',
    trialStartBtn: 'Start 3-day free trial', trialStarted: 'Your 3-day free trial has started. Enjoy!',
  },
  tr: {
    tagline: 'Sakin bir mini golf yolculuğu',
    tapToStart: 'Başlamak için dokun',
    play: 'Oyna', continueAt: 'Dünya {w} · Delik {h}',
    levels: 'Seviyeler', settings: 'Ayarlar', mainMenu: 'Ana menü',
    strokes: 'Vuruş', par: 'Par', world: 'Dünya', hole: 'Delik',
    allLevels: 'Dünyalar ve delikler', paused: 'Duraklatıldı', resume: 'Devam et', restart: 'Yeniden başla', retry: 'Tekrar dene',
    language: 'Dil', music: 'Müzik', sfx: 'Ses efektleri', vibration: 'Titreşim',
    privacy: 'Gizlilik', terms: 'Şartlar', support: 'Destek', restore: 'Satın alımı geri yükle',
    nextHole: 'Sonraki delik', nextWorld: 'Sonraki dünya', holeInOne: 'Tek vuruşta!',
    eagle: 'Eagle!', birdie: 'Birdie!', parDone: 'Par', bogey: 'Bogey', finished: 'Tamamlandı',
    strokesOf: '{s} vuruş · par {p}',
    holeLocked: 'Açmak için önceki deliği bitir',
    worldLocked: 'Açmak için {name} bölümünü bitir',
    worldComplete: 'Dünya tamamlandı!',
    allDone: 'Tüm parkurları bitirdin. Oynadığın için teşekkürler!',
    splash: 'Suya düştü! +1 vuruş', lava: 'Çok sıcak! +1 vuruş',
    trialLeft: 'Ücretsiz deneme: {d} kaldı', trialDays: '{n} gün', trialDay: '1 gün', trialHours: '{n} saat',
    fullVersion: 'Tam sürüm',
    trialOverTitle: 'Ücretsiz deneme süren bitti',
    trialOverBody: 'İlk üç günü beğendiğini umuyoruz. Oyunun tamamını tek seferlik satın alımla aç ve sonsuza kadar oyna.',
    perk1: '12 dünya, 18 delikli 12 saha, 216 delik', perk2: 'Özgün, dinlendirici müzikler', perk3: 'Tek seferlik ödeme. Reklamları kaldırır. Abonelik yok.',
    adPrivacy: 'Reklam gizlilik seçenekleri', skipHole: 'Deliği atla', skipSub: 'Kısa bir video izle', adNotReady: 'Video henüz hazır değil. Birazdan tekrar dene.', holeSkipped: 'Delik atlandı',
    unlock: 'Tam oyunu aç', notNow: 'Şimdi değil',
    purchased: 'Teşekkürler! Tam oyun açıldı.', restored: 'Satın alım geri yüklendi.', nothingToRestore: 'Önceki bir satın alım bulunamadı.',
    storeUnavailable: 'Mağazaya şu an ulaşılamıyor. Lütfen sonra tekrar dene.',
    starsTotal: '★ {n} / {m}',
    trialStartTitle: '3 gün ücretsiz oyna', trialStartBody: 'Tüm dünyaları oynamak için 3 günlük ücretsiz denemeni başlat. Ödeme gerekmez, hiçbir şey otomatik yenilenmez.',
    trialStartBtn: '3 günlük ücretsiz denemeyi başlat', trialStarted: '3 günlük ücretsiz denemen başladı. İyi eğlenceler!',
  },
};

let lang = 'en';
export function setLang(l) { lang = LANGS.includes(l) ? l : 'en'; document.documentElement.lang = lang; }
export function getLang() { return lang; }
export function t(key, vars) {
  let s = (STR[lang] && STR[lang][key]) ?? STR.en[key] ?? key;
  if (vars) for (const k in vars) s = s.replaceAll('{' + k + '}', vars[k]);
  return s;
}
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
}
