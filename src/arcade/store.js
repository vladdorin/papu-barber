// Date locale ale Arcade: setări, recorduri personale și coada de scoruri care așteaptă trimiterea.
// Funcționează fără internet. Coada se golește când există conexiune și utilizatorul e conectat.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { arcadeMyScores, arcadeSubmit, getSession } from '../api';

const KEYS = {
  settings: 'papu-arcade-settings-v1',
  records: 'papu-arcade-records-v1',
  queue: 'papu-arcade-queue-v1',
};

export const GAME_ID = 'perfect_line';

async function read(key, fallback) {
  try {
    const v = await AsyncStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch (e) {
    return fallback;
  }
}

async function write(key, value) {
  await AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});
}

// ── Setări ────────────────────────────────────────────────────────────────

const DEFAULT_SETTINGS = { sound: true, haptics: true };

export async function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...(await read(KEYS.settings, {})) };
}

export async function saveSettings(settings) {
  await write(KEYS.settings, settings);
}

// ── Recorduri personale ───────────────────────────────────────────────────
// id: 'practice:falca' | 'ranked' | 'daily:2026-12-23'

export async function loadRecords() {
  return read(KEYS.records, {});
}

export async function saveRecord(id, result) {
  const all = await loadRecords();
  const prev = all[id];
  const isNewBest = !prev || result.score > prev.score;
  if (isNewBest) {
    all[id] = {
      score: result.score,
      accuracy: result.accuracy,
      completion: result.completion,
      timeMs: result.timeMs,
      maxCombo: result.maxCombo,
      at: Date.now(),
    };
    await write(KEYS.records, all);
  }
  return { best: all[id], isNewBest };
}

// ── Coada de trimiteri ────────────────────────────────────────────────────
// Stări:
//   pending    = salvat pe telefon, nu a ajuns la server încă
//   unverified = serverul l-a primit, dar scorul nu e verificat încă
//   accepted   = serverul l-a verificat și e în clasament
//   blocked    = nu ai acceptat clasamentul (trimis după ce ai ieșit din clasament)

export async function loadQueue() {
  return read(KEYS.queue, []);
}

export async function enqueueScore({ userId, mode, challengeDate, result, samples }) {
  const queue = await loadQueue();
  const clientId = newClientId();
  queue.push({
    clientId,
    userId,
    mode,
    challengeDate,
    status: 'pending',
    score: result.score,
    createdAt: Date.now(),
    payload: {
      client_id: clientId,
      game: GAME_ID,
      mode,
      challenge_date: challengeDate,
      score: result.score,
      accuracy: result.accuracy,
      completion: result.completion,
      speed: result.speed,
      consistency: result.consistency,
      time_ms: result.timeMs,
      max_combo: result.maxCombo,
      mistakes: result.mistakes,
      samples,
    },
  });
  // ținem coada scurtă, dar nu aruncăm niciodată un scor care nu e încă acceptat
  const open = queue.filter((i) => i.status !== 'accepted');
  const done = queue.filter((i) => i.status === 'accepted').slice(-20);
  await write(KEYS.queue, [...done, ...open]);
  return clientId;
}

export function newClientId() {
  // UUID v4 generat local; serverul îl folosește ca cheie unică împotriva trimiterilor duble
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else if (i === 19) out += hex[(Math.random() * 4) | 8];
    else out += hex[(Math.random() * 16) | 0];
  }
  return out;
}

let syncing = false;

// Trimite scorurile așteptătoare și actualizează starea celor deja trimise.
// Nu aruncă erori: dacă nu e net, scorurile rămân în coadă.
export async function syncQueue() {
  if (syncing) return;
  syncing = true;
  try {
    const session = await getSession();
    if (!session) return;
    const userId = session.user.id;
    const queue = await loadQueue();

    for (const item of queue) {
      if (item.userId !== userId) continue;
      if (item.status !== 'pending') continue;
      try {
        const res = await arcadeSubmit(item.payload);
        if (res.status === 'accepted' || res.status === 'duplicate') {
          item.status = 'unverified';
          item.payload.samples = null; // traseul e pe server; nu mai ținem o copie locală
        } else if (res.status === 'not_opted_in') {
          item.status = 'blocked';
        }
        // rate_limited și auth_required: rămân în coadă
      } catch (e) {
        // fără net sau eroare de server: încercăm data viitoare
      }
    }

    // verificarea: ce a acceptat serverul ca fiind valid
    const pendingVerify = queue.some((i) => i.userId === userId && i.status === 'unverified');
    if (pendingVerify) {
      try {
        const mine = await arcadeMyScores(50);
        const verifiedIds = new Set(mine.filter((m) => m.verified).map((m) => m.client_id));
        for (const item of queue) {
          if (item.userId === userId && item.status === 'unverified' && verifiedIds.has(item.clientId)) {
            item.status = 'accepted';
          }
        }
      } catch (e) {
        // fără net: rămâne „în verificare”
      }
    }

    await write(KEYS.queue, queue);
  } finally {
    syncing = false;
  }
}

// Numărul de scoruri pe fiecare stare, pentru ecranul de rezultate
export function summarize(queue, userId) {
  const out = { pending: 0, unverified: 0, accepted: 0, blocked: 0 };
  for (const i of queue) {
    if (i.userId === userId && out[i.status] !== undefined) out[i.status]++;
  }
  return out;
}
