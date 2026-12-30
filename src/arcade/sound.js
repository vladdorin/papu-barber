// Efecte sonore pentru Arcade. Sunetele sunt generate local (fără pachete plătite).
// Pe iPhone, în modul silențios, nu se aud (playsInSilentModeIOS = false).
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

const FILES = {
  cut: require('../../assets/sfx/cut.wav'),
  good: require('../../assets/sfx/good.wav'),
  miss: require('../../assets/sfx/miss.wav'),
  combo: require('../../assets/sfx/combo.wav'),
};

let sounds = null;
let loading = null;
let enabled = true;
let lastPlay = {};

export function setSoundEnabled(value) {
  enabled = value;
}

export async function loadSounds() {
  if (sounds) return sounds;
  if (loading) return loading;
  loading = (async () => {
    try {
      await setAudioModeAsync({
        playsInSilentMode: false,
        interruptionMode: 'duckOthers',
      });
    } catch (e) {
      // dacă modul audio nu se poate seta, jocul merge fără sunet
    }
    const out = {};
    for (const [name, file] of Object.entries(FILES)) {
      try {
        const player = createAudioPlayer(file);
        player.volume = 0.5;
        out[name] = player;
      } catch (e) {
        // un sunet lipsă nu oprește jocul
      }
    }
    sounds = out;
    return out;
  })();
  return loading;
}

// Redă un sunet, dar nu mai des decât un prag, ca să nu se aglomereze tăierile
const MIN_GAP = { cut: 110, good: 200, miss: 300, combo: 300 };

export function play(name) {
  if (!enabled || !sounds || !sounds[name]) return;
  const now = Date.now();
  if (lastPlay[name] && now - lastPlay[name] < (MIN_GAP[name] || 150)) return;
  lastPlay[name] = now;
  const player = sounds[name];
  player.seekTo(0).catch(() => {});
  player.play();
}

export async function unloadSounds() {
  const current = sounds;
  sounds = null;
  loading = null;
  if (!current) return;
  for (const s of Object.values(current)) {
    try {
      s.remove();
    } catch (e) {
      // ignorăm: nu mai e nevoie de el
    }
  }
}
