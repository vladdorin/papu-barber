// Papu Run: motorul jocului, fără desenare. Tăietorul aleargă automat; sari (tap) sau alunecă (swipe în jos).
// Toate pozițiile obstacolelor și ale monedelor sunt în coordonate de traseu (tx): ecran x = tx - distanță.

export const W = 360;
export const H = 640;
export const GROUND_Y = 540; // linia solului (de sus în jos)
export const RUN_X = 64; // poziția orizontală a jucătorului
export const RUN_W = 34;
export const STAND_H = 52;
export const SLIDE_H = 24;
export const GRAVITY = 1800;
export const JUMP_V = 600; // viteza inițială în sus; înălțimea maximă ≈ 100 px
export const FAST_FALL_V = 900;
export const DOUBLE_JUMP_V = 300; // a doua săritură în aer, din cădere: adaugă doar ~25 px
export const SLIDE_TIME = 0.55;
export const SPEED_MIN = 240;
export const SPEED_MAX = 430;
export const SPEED_PER_PX = 0.03; // cât crește viteza pe fiecare pixel parcurs

// Obstacole de jos (se sar). Chair e lat și jos. Shelf e un raft suspendat: trebuie alunecat pe dedesubt.
export const LOW = {
  comb: { w: 22, h: 30 },
  shampoo: { w: 24, h: 44 },
  product: { w: 28, h: 36 },
  dryer: { w: 30, h: 34 },
  spray: { w: 20, h: 58 },
  bowl: { w: 36, h: 22 },
};
export const CHAIR = { w: 56, h: 40 };
export const SHELF = { w: 64, top: 140, h: 110 }; // se întinde de la GROUND-140 până la GROUND-30 (mai sus decât cel mai înalt salt, cu dublu salt cu tot)

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function speedAt(dist) {
  return Math.min(SPEED_MAX, SPEED_MIN + SPEED_PER_PX * dist);
}

export function newRun(seed = Date.now()) {
  return {
    status: 'ready', // ready | playing | over
    rng: mulberry32(seed),
    seed,
    t: 0,
    dist: 0, // distanța parcursă, în px de traseu
    lift: 0, // înălțimea față de sol (în sus pozitiv)
    vy: 0,
    sliding: 0, // secunde rămase de alunecare
    obstacles: [], // { type, kind: 'low'|'shelf', tx, w, h }
    coins: [], // { tx, cy, taken }
    nextTx: W + 120, // unde începe următorul șablon (traseu)
    coinsTaken: 0,
    lastObstacleTx: -Infinity,
    airJumps: 1, // a doua săritură, disponibilă o dată pe aer
    hitObstacle: null,
  };
}

// Pentru cadrul curent: poziția pe ecran și cutia jucătorului
export function screenX(s, tx) {
  return tx - s.dist;
}

export function runnerBox(s) {
  const h = s.sliding > 0 ? SLIDE_H : STAND_H;
  const bottom = GROUND_Y - s.lift;
  return { x: RUN_X, y: bottom - h, w: RUN_W, h };
}

export function obstacleBox(s, o) {
  const x = screenX(s, o.tx);
  if (o.kind === 'shelf') return { x, y: GROUND_Y - SHELF.top, w: o.w, h: SHELF.h };
  return { x, y: GROUND_Y - o.h, w: o.w, h: o.h };
}

export function overlaps(a, b, pad = 4) {
  return a.x + pad < b.x + b.w - pad && a.x + a.w - pad > b.x + pad && a.y + pad < b.y + b.h - pad && a.y + a.h - pad > b.y + pad;
}

export function jump(s) {
  if (s.status === 'ready') s.status = 'playing';
  if (s.status !== 'playing' || s.sliding > 0) return false;
  if (s.lift === 0) {
    s.vy = JUMP_V;
    s.lift = 0.001;
    return true;
  }
  // în aer: a doua săritură, doar când cobori și o singură dată
  if (s.airJumps > 0 && s.vy < 0) {
    s.airJumps -= 1;
    s.vy = DOUBLE_JUMP_V;
    return true;
  }
  return false;
}

export function slide(s) {
  if (s.status === 'ready') s.status = 'playing';
  if (s.status !== 'playing') return false;
  if (s.lift > 0) {
    s.vy = -FAST_FALL_V; // în aer, în jos = cădere rapidă
    return true;
  }
  s.sliding = SLIDE_TIME;
  return true;
}

export function coinsScore(s) {
  return s.coinsTaken * 5;
}

// Scorul: metri (distanța / 10) + 5 puncte pentru fiecare monedă
export function score(s) {
  return Math.floor(s.dist / 10) + coinsScore(s);
}

// Alege tipul șablonului după distanța parcursă (metri). Cu cât mergi mai departe, apar tipuri mai grele.
function pickPattern(s) {
  const m = s.dist / 10;
  const r = s.rng();
  if (m >= 90 && r < 0.28) return 'shelf';
  if (m >= 30 && r < 0.45) return 'chair';
  return 'low';
}

// Un șablon: obstacole la un punct de start tx. Întoarce capătul din dreapta (tx).
function spawnPattern(s, tx) {
  const kind = pickPattern(s);
  if (kind === 'shelf') {
    s.obstacles.push({ type: 'shelf', kind: 'shelf', tx, w: SHELF.w, h: SHELF.h });
    s.lastObstacleTx = tx;
    return tx + SHELF.w;
  }
  if (kind === 'chair') {
    s.obstacles.push({ type: 'chair', kind: 'low', tx, w: CHAIR.w, h: CHAIR.h });
    s.lastObstacleTx = tx;
    return tx + CHAIR.w;
  }
  const names = Object.keys(LOW);
  const name = names[Math.floor(s.rng() * names.length)];
  const d = LOW[name];
  s.obstacles.push({ type: name, kind: 'low', tx, w: d.w, h: d.h });
  s.lastObstacleTx = tx;
  return tx + d.w;
}

// Monede în golul dintre două șabloane: un șir ordonat, cu puțină variație (distanță, înălțime, poziție),
// de la sol (~40 px, se iau alergând) până sus (~90 px, cer un salt) și înapoi.
// Monedele stau strict în golul liber, deci nu se suprapun niciodată cu obstacolele.
export function fillCoins(s, fromTx, toTx) {
  const from = fromTx + 30;
  const to = toTx - 30;
  const room = to - from;
  let n = Math.min(4, Math.floor(room / 46) + 1);
  if (n < 3) return;
  const spacing = 46 + s.rng() * 8; // 46–54 px între monede
  const span = (n - 1) * spacing;
  const start = from + s.rng() * Math.max(0, room - span); // poziția șirului în gol
  const base = 34 + s.rng() * 14; // înălțimea de la capăt (34–48 px)
  const peak = 78 + s.rng() * 22; // înălțimea de vârf (78–100 px)
  for (let k = 0; k < n; k++) {
    const t = n === 1 ? 0 : k / (n - 1);
    const jitter = (s.rng() - 0.5) * 10; // ±5 px
    const cy = Math.min(108, Math.max(28, base + (peak - base) * Math.sin(Math.PI * t) + jitter));
    s.coins.push({ tx: start + k * spacing, cy, taken: false });
  }
}

// Avansează jocul cu dt secunde
export function step(s, dt) {
  if (s.status !== 'playing') return;
  const speed = speedAt(s.dist);
  s.t += dt;
  s.dist += speed * dt;

  // fizica săriturii
  if (s.lift > 0 || s.vy !== 0) {
    s.vy -= GRAVITY * dt;
    s.lift += s.vy * dt;
    if (s.lift <= 0) {
      s.lift = 0;
      s.vy = 0;
      s.airJumps = 1;
    }
  }
  if (s.sliding > 0) s.sliding = Math.max(0, s.sliding - dt);

  // șabloane noi, când următorul începe să intre pe ecran
  while (s.nextTx - s.dist <= W + 10) {
    const start = s.nextTx;
    const end = spawnPattern(s, start);
    // timp de respiro: ~1 s la viteza curentă, ca să aterizezi sau să te ridici
    const gapPx = speed * (0.95 + 0.15 * s.rng()) + 80;
    s.nextTx = end + gapPx;
    // monedele din gol intră pe ecran odată cu șablonul, din dreapta, și nu în fiecare gol
    if (s.rng() < 0.35) fillCoins(s, end, s.nextTx);
  }

  // ciocnirile cu obstacolele
  const box = runnerBox(s);
  for (const o of s.obstacles) {
    if (overlaps(box, obstacleBox(s, o))) {
      s.status = 'over';
      s.hitObstacle = o.type;
      return;
    }
  }

  // monedele
  for (const c of s.coins) {
    if (c.taken) continue;
    const cx = screenX(s, c.tx);
    const cy = GROUND_Y - c.cy;
    const coinBox = { x: cx - 8, y: cy - 8, w: 16, h: 16 };
    if (overlaps(box, coinBox, 0)) {
      c.taken = true;
      s.coinsTaken += 1;
    }
  }

  // curățăm ce a ieșit din ecran
  s.obstacles = s.obstacles.filter((o) => screenX(s, o.tx) + o.w > -40);
  s.coins = s.coins.filter((c) => !c.taken && screenX(s, c.tx) > -40);
}

export function restart(prevSeed) {
  return newRun((prevSeed || Date.now()) + 1);
}
