// Perfect Line: logica jocului, fără React și fără date din telefon.
// Totul e determinist: aceleași trasee și aceeași dată dau exact același scor.
// Aceeași funcție poate fi refolosită pe server ca să verifice scorurile.

export const SAMPLE_MS = 50; // un punct de traseu la fiecare 50 ms
export const MIN_SESSION_MS = 30000; // sesiunile durează cel puțin 30 s
export const MAX_SESSION_MS = 90000; // și cel mult 90 s
const CONTOUR_POINTS = 160; // puncte uniform distribuite pe linia ideală
const COMPLETE_AT = 0.98; // acoperire care încheie sesiunea
const MIN_SPEED_PX = 0.05; // sub această mișcare (unități de desen) e doar tremurul mâinii

// ── Forme ─────────────────────────────────────────────────────────────────
// Coordonate în sistemul desenului 300 x 380.

function cubicPoints(p0, p1, p2, p3, steps = 400) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({
      x: u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      y: u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    });
  }
  return out;
}

function linePoints(a, b, steps = 100) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t });
  }
  return out;
}

const SHAPES = {
  // Linia frunții: un arc de la tâmplă până la cealaltă
  frunte: () => cubicPoints([40, 170], [70, 40], [230, 30], [262, 160]),
  // Linia bărbiei: de la tâmplă, pe fălcă, până sub bărbie
  falca: () => [
    ...cubicPoints([206, 200], [246, 236], [246, 300], [176, 336]),
    ...linePoints([176, 336], [120, 352]),
  ],
  // Zigzag pe ceafă: trepte care coboară
  zig: () => {
    const out = [];
    for (let i = 0; i <= 800; i++) {
      const k = (i / 800) * 10;
      const f = k - Math.floor(k);
      out.push({ x: 50 + 40 * f, y: 70 + 28 * k });
    }
    return out;
  },
};

// Lungimea de arc, redistribuită uniform: progresul de acoperire e corect pe toată linia
function resampleByArcLength(dense, n) {
  const cum = [0];
  for (let i = 1; i < dense.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y));
  }
  const total = cum[cum.length - 1];
  const out = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const target = (total * k) / (n - 1);
    while (j < cum.length - 2 && cum[j + 1] < target) j++;
    const seg = cum[j + 1] - cum[j] || 1;
    const f = (target - cum[j]) / seg;
    out.push({
      x: dense[j].x + (dense[j + 1].x - dense[j].x) * f,
      y: dense[j].y + (dense[j + 1].y - dense[j].y) * f,
    });
  }
  return out;
}

// ── Configurații ──────────────────────────────────────────────────────────

// Nivelele de exersare (nu intră în clasament)
export const PRACTICE = [
  { id: 'frunte', title: 'Frunte', blurb: 'Arcul frunții. Începe aici.', shape: 'frunte', tol: 10, capMs: 45000, parMs: 20000 },
  { id: 'falca', title: 'Fălcă', blurb: 'Linia bărbiei, de la tâmplă la gât.', shape: 'falca', tol: 8, capMs: 60000, parMs: 26000 },
  { id: 'zig', title: 'Zigzag', blurb: 'Trepte pe ceafă. Cel mai greu.', shape: 'zig', tol: 6, capMs: 75000, parMs: 36000 },
];

// Clasamentul standard: mereu aceeași linie, aceeași toleranță
export const RANKED = { id: 'ranked', title: 'Standard', shape: 'falca', tol: 8, capMs: 60000, parMs: 26000 };

// Provocarea zilei: aceeași linie pentru toți, deplasată puțin, pe baza datei
export function dailyChallenge(dateKey) {
  const rng = mulberry32(hashString(`perfect-line:${dateKey}`));
  return {
    id: `daily-${dateKey}`,
    title: 'Provocarea zilei',
    shape: 'falca',
    tol: 8,
    capMs: 60000,
    parMs: 26000,
    dx: Math.round((rng() - 0.5) * 24),
    dy: Math.round((rng() - 0.5) * 16),
  };
}

export function contourFor(config) {
  const dense = SHAPES[config.shape]();
  const pts = resampleByArcLength(dense, CONTOUR_POINTS);
  const dx = config.dx || 0;
  const dy = config.dy || 0;
  return pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

// ── Scor ──────────────────────────────────────────────────────────────────
// samples: [t_ms, x, y, t_ms, x, y, ...], la fiecare SAMPLE_MS
// Formula: scor de bază = 50% precizie + 25% acoperire + 15% viteză + 10% consistență.
// Multiplicator de combo: până la 1.5 (după 100 de puncte consecutive în bandă).
// Penalizare: 4 puncte pentru fiecare ieșire din bandă. Scorul e între 0 și 1000.
export function scoreSession(config, samples) {
  const contour = contourFor(config);
  const N = contour.length;
  const covered = new Uint8Array(N);
  const tol2 = config.tol * config.tol;

  let coveredCount = 0;
  let completeAt = null;
  let moving = 0;
  let inBand = 0;
  let mistakes = 0;
  let combo = 0;
  let maxCombo = 0;
  let wasInBand = true;
  const speeds = [];

  const frames = Math.floor(samples.length / 3);
  let prevT = null;
  let prevX = 0;
  let prevY = 0;

  for (let i = 0; i < frames; i++) {
    const t = samples[3 * i];
    const x = samples[3 * i + 1];
    const y = samples[3 * i + 2];

    let isMoving = false;
    if (prevT !== null) {
      const d = Math.hypot(x - prevX, y - prevY);
      const dt = (t - prevT) / 1000;
      if (d >= MIN_SPEED_PX && dt > 0) {
        isMoving = true;
        speeds.push(d / dt);
      }
    }
    prevT = t;
    prevX = x;
    prevY = y;
    if (!isMoving) continue;

    moving++;
    let nearest = Infinity;
    for (let j = 0; j < N; j++) {
      const q = contour[j];
      const d2 = (q.x - x) ** 2 + (q.y - y) ** 2;
      if (d2 < nearest) nearest = d2;
      if (d2 <= tol2 && !covered[j]) {
        covered[j] = 1;
        coveredCount++;
      }
    }

    const ok = nearest <= tol2;
    if (ok) {
      inBand++;
      combo++;
      if (combo > maxCombo) maxCombo = combo;
    } else {
      combo = 0;
      if (wasInBand) mistakes++; // o singură penalizare pe fiecare ieșire din bandă
    }
    wasInBand = ok;

    if (completeAt === null && coveredCount / N >= COMPLETE_AT) completeAt = t;
  }

  const accuracy = moving ? inBand / moving : 0;
  const completion = coveredCount / N;
  const speed =
    completeAt === null ? 0 : clamp01((config.capMs - completeAt) / (config.capMs - config.parMs));

  let consistency = 0;
  if (speeds.length >= 5) {
    const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
    const variance = speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / speeds.length;
    const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;
    consistency = clamp01(1 - cv);
  }

  const mult = 1 + Math.min(maxCombo, 100) / 200;
  const base = 100 * (0.5 * accuracy + 0.25 * completion + 0.15 * speed + 0.1 * consistency);
  const raw = base * 6 * mult - mistakes * 4;
  const endMs = completeAt !== null ? Math.max(completeAt, MIN_SESSION_MS) : config.capMs;

  return {
    score: Math.max(0, Math.min(1000, Math.round(raw))),
    accuracy: Math.round(accuracy * 100),
    completion: Math.round(completion * 100),
    speed: Math.round(speed * 100),
    consistency: Math.round(consistency * 100),
    timeMs: Math.round(endMs),
    maxCombo,
    mistakes,
    completed: completeAt !== null,
  };
}

// ── Utilitare ─────────────────────────────────────────────────────────────

export function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
