import AsyncStorage from '@react-native-async-storage/async-storage';

// Punctajele maxime per joc și nivel se țin local, pe telefon
const KEY = 'papu-arcade-best';

export async function loadBest() {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) || '{}');
  } catch (e) {
    return {};
  }
}

export async function saveBest(id, stars) {
  const b = await loadBest();
  if (stars > (b[id] || 0)) {
    b[id] = stars;
    await AsyncStorage.setItem(KEY, JSON.stringify(b)).catch(() => {});
  }
  return b;
}

export function starsFor(pct) {
  if (pct >= 90) return 3;
  if (pct >= 75) return 2;
  if (pct >= 55) return 1;
  return 0;
}

export function starStr(n) {
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}

export const clamp01 = (v) => Math.min(1, Math.max(0, v));
