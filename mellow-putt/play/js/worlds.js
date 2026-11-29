// The 12 environments. Each world defines its look, its hazards and its music mood.
// features: weights used by the hole generator (see levels.js)
// music: root = MIDI note of the key, scale = interval set, bpm = arpeggio pace, wave = pluck timbre
export const HOLES_PER_WORLD = 18;   // a full 18-hole course in every world

const MAJ_PENTA = [0, 2, 4, 7, 9];
const MIN_PENTA = [0, 3, 5, 7, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];

export const WORLDS = [
  { id: 'lakeside', name: { en: 'Lakeside Meadow', tr: 'Göl Kenarı Çayırı' },
    sky: ['#c9d6cf', '#e6e1d3'], ground: '#6d8a63', grass: ['#7fa46a', '#779c63'], wall: '#e8e1d0', wallSide: '#9d927c',
    hazard: 'water', scenery: 'lake', accent: '#c9a96e',
    features: { water: 1, sand: 0.3, bumper: 0.2 },
    music: { root: 60, scale: MAJ_PENTA, bpm: 68, wave: 'triangle', prog: [0, 5, 3, 4], brightness: 1800 } },
  { id: 'mountain', name: { en: 'Mountain Slope', tr: 'Dağ Yamacı' },
    sky: ['#c3cdd3', '#e4e6e2'], ground: '#6b7d6a', grass: ['#8aa37a', '#829b72'], wall: '#d6d2ca', wallSide: '#8a857c',
    hazard: 'water', scenery: 'mountain', accent: '#d9c8a0',
    features: { slope: 1.2, sand: 0.3, block: 0.4 },
    music: { root: 62, scale: MAJ_PENTA, bpm: 62, wave: 'sine', prog: [0, 3, 5, 4], brightness: 1500 } },
  { id: 'desert', name: { en: 'Desert Canyon', tr: 'Çöl Kanyonu' },
    sky: ['#e3c9a8', '#efe2cc'], ground: '#c39a72', grass: ['#a9b07a', '#a1a872'], wall: '#e3cba8', wallSide: '#a8805a',
    hazard: 'water', scenery: 'desert', accent: '#c98b5a',
    features: { sand: 1.4, block: 0.5, slope: 0.3 },
    music: { root: 57, scale: MIN_PENTA, bpm: 60, wave: 'triangle', prog: [0, 3, 5, 3], brightness: 1400 } },
  { id: 'beach', name: { en: 'Tropical Beach', tr: 'Tropik Sahil' },
    sky: ['#bfdcdc', '#ece6d6'], ground: '#e2d2ad', grass: ['#86b98e', '#7eb186'], wall: '#f1eadb', wallSide: '#b9a684',
    hazard: 'water', scenery: 'beach', accent: '#d9a86c',
    features: { water: 1, sand: 1, bumper: 0.6 },
    music: { root: 65, scale: MAJ_PENTA, bpm: 72, wave: 'triangle', prog: [0, 4, 5, 3], brightness: 2000 } },
  { id: 'forest', name: { en: 'Autumn Forest', tr: 'Sonbahar Ormanı' },
    sky: ['#e2c9a6', '#efe0c8'], ground: '#7a6347', grass: ['#99a568', '#919d61'], wall: '#8a6446', wallSide: '#5a3f2b',
    hazard: 'water', scenery: 'forest', accent: '#c9783e',
    features: { block: 1.2, slope: 0.5, sand: 0.4, mover: 0.4 },
    music: { root: 59, scale: DORIAN, bpm: 58, wave: 'sine', prog: [0, 3, 4, 0], brightness: 1300 } },
  { id: 'frozen', name: { en: 'Frozen Lake', tr: 'Donmuş Göl' },
    sky: ['#d3dde5', '#eef1f3'], ground: '#dfe6ea', grass: ['#c9dbe3', '#c1d3dc'], wall: '#f6f7f8', wallSide: '#9fb0bd',
    hazard: 'water', scenery: 'snow', accent: '#8fb3cc',
    features: { ice: 1.6, water: 0.5, bumper: 0.4 },
    music: { root: 64, scale: LYDIAN, bpm: 54, wave: 'sine', prog: [0, 1, 0, 4], brightness: 2400 } },
  { id: 'blossom', name: { en: 'Cherry Blossom Garden', tr: 'Kiraz Çiçeği Bahçesi' },
    sky: ['#ead6d6', '#f4ebe8'], ground: '#7d8f68', grass: ['#93ad7f', '#8ba577'], wall: '#6e4a3e', wallSide: '#45302a',
    hazard: 'water', scenery: 'blossom', accent: '#d9a0ad',
    features: { spinner: 1.2, water: 0.6, bumper: 0.3 },
    music: { root: 62, scale: [0, 2, 5, 7, 9], bpm: 60, wave: 'triangle', prog: [0, 5, 3, 4], brightness: 1700 } },
  { id: 'volcano', name: { en: 'Volcano Ridge', tr: 'Volkan Sırtı' },
    sky: ['#6b4f4a', '#5a4440'], ground: '#544543', grass: ['#6d7a55', '#66724f'], wall: '#4a4040', wallSide: '#2a2222',
    hazard: 'lava', scenery: 'volcano', accent: '#e0874a',
    features: { water: 1.2, boost: 1, slope: 0.5, block: 0.4 },
    music: { root: 55, scale: MIN_PENTA, bpm: 56, wave: 'sine', prog: [0, 5, 3, 4], brightness: 1100 } },
  { id: 'bayou', name: { en: 'Moonlit Marsh', tr: 'Ay Işığında Bataklık' },
    sky: ['#3c4a5e', '#3a4a50'], ground: '#3e524a', grass: ['#557a63', '#4f735d'], wall: '#bdb8a2', wallSide: '#6b6855',
    hazard: 'water', scenery: 'night', accent: '#d8d39a',
    features: { mover: 1.3, water: 0.8, sand: 0.3 },
    music: { root: 57, scale: DORIAN, bpm: 52, wave: 'sine', prog: [0, 3, 0, 4], brightness: 1200 } },
  { id: 'coral', name: { en: 'Coral Lagoon', tr: 'Mercan Lagünü' },
    sky: ['#9cc8c6', '#d8e6df'], ground: '#dccfae', grass: ['#77b5a1', '#70ad99'], wall: '#e6a08f', wallSide: '#a8685a',
    hazard: 'water', scenery: 'coral', accent: '#e0b48a',
    features: { bumper: 1.4, slope: 0.8, water: 0.5 },
    music: { root: 63, scale: MAJ_PENTA, bpm: 64, wave: 'triangle', prog: [0, 3, 5, 4], brightness: 2100 } },
  { id: 'lavender', name: { en: 'Lavender Fields', tr: 'Lavanta Tarlaları' },
    sky: ['#d6cde0', '#efebf1'], ground: '#7d7290', grass: ['#97ad7d', '#8fa575'], wall: '#ece6dc', wallSide: '#a2968a',
    hazard: 'water', scenery: 'lavender', accent: '#a98bc9',
    features: { slope: 0.8, spinner: 0.7, mover: 0.6, sand: 0.5, water: 0.5 },
    music: { root: 60, scale: LYDIAN, bpm: 58, wave: 'sine', prog: [0, 4, 5, 3], brightness: 1600 } },
  { id: 'summit', name: { en: 'Starlight Summit', tr: 'Yıldızlı Zirve' },
    sky: ['#3a3f6a', '#30355a'], ground: '#343a5e', grass: ['#5a7399', '#546c91'], wall: '#dcd9ee', wallSide: '#7a77a3',
    hazard: 'water', scenery: 'stars', accent: '#b9c3ea',
    features: { ice: 0.6, spinner: 0.7, mover: 0.7, boost: 0.6, bumper: 0.6, slope: 0.6, water: 0.6 },
    music: { root: 61, scale: LYDIAN, bpm: 50, wave: 'sine', prog: [0, 1, 5, 4], brightness: 2600 } },
];

export const TOTAL_HOLES = WORLDS.length * HOLES_PER_WORLD;
export const holeIndex = (w, h) => w * HOLES_PER_WORLD + h;
