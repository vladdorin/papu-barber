// Motorul Flappy Scissors: fizică, obstacole, coliziuni, scor și dificultate.
// Fără dependențe de React Native, ca să poată fi testat în Node.
// Coordonatele sunt în unități logice: lumea are W × H, iar ecranul le scalează.

export const W = 360;
export const H = 640;
export const GROUND_H = 56; // zona de jos (podeaua), unde se termină jocul
export const SCISSORS_X = 96; // poziția pe orizontală a foarfecelor
export const SCISSORS_R = 16; // raza de coliziune a foarfecelor

export const GRAVITY = 1500; // unități/s²
export const FLAP_V = -460; // impuls în sus la fiecare atingere (unități/s)
export const MAX_FALL = 640;

export const POLE_W = 56;
export const SPACING = 220; // distanța pe orizontală între două perechi de stâlpi
export const SPEED_MIN = 150; // unități/s la început
export const SPEED_MAX = 230; // limita de viteză
export const GAP_MAX = 176; // deschiderea la început
export const GAP_MIN = 124; // deschiderea minimă, atinsă după mai multe puncte
const CAP = 72; // distanța minimă față de marginile ecranului pentru centrul deschiderii
const MAX_GAP_SHIFT = 110; // cât poate sări centrul deschiderii de la o pereche la alta

// generator pseudo-aleator determinist (mulberry32), ca să poată fi repetat în teste
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// dificultatea depinde de scor, dar e limitată, ca jocul să rămână corect
export function difficulty(score) {
  const speed = Math.min(SPEED_MAX, SPEED_MIN + score * 3);
  const gap = Math.max(GAP_MIN, GAP_MAX - score * 2.5);
  return { speed, gap };
}

// centrul deschiderii pentru o pereche nouă, aproape de cea anterioară (ca să fie corect)
function nextGapY(prevY, gap, rand) {
  const lo = Math.max(CAP + gap / 2, prevY - MAX_GAP_SHIFT);
  const hi = Math.min(H - GROUND_H - CAP - gap / 2, prevY + MAX_GAP_SHIFT);
  const low = Math.min(lo, hi);
  const high = Math.max(lo, hi);
  return low + (high - low) * rand();
}

export function newGame(seed = Date.now()) {
  const rand = rng(seed);
  const { gap } = difficulty(0);
  const firstY = H * 0.5;
  const state = {
    status: 'ready', // ready | playing | over
    seed,
    rand,
    t: 0,
    y: H * 0.42,
    vy: 0,
    rot: 0,
    score: 0,
    best: 0,
    pipes: [],
    lastGapY: firstY,
    distance: 0, // distanța parcursă pe orizontală, în unități
    crashed: null, // motivul încheierii: 'pole' | 'ceiling' | 'floor'
    flapCount: 0,
  };
  // prima pereche apare departe, ca jucătorul să aibă timp să înceapă
  spawnPipe(state, W + 140, gap);
  return state;
}

function spawnPipe(state, x, gap) {
  const y = nextGapY(state.lastGapY, gap, state.rand);
  state.pipes.push({ x, gapY: y, gap, passed: false });
  state.lastGapY = y;
}

// apasă o dată: începe jocul sau bate din aripi
export function flap(state) {
  if (state.status === 'over') return state;
  if (state.status === 'ready') state.status = 'playing';
  state.vy = FLAP_V;
  state.flapCount += 1;
  return state;
}

// avansează jocul cu dt secunde (de exemplu 1/60)
export function step(state, dt) {
  if (state.status !== 'playing') return state;
  const { speed, gap } = difficulty(state.score);
  state.t += dt;
  state.distance += speed * dt;

  // fizică verticală
  state.vy = Math.min(MAX_FALL, state.vy + GRAVITY * dt);
  state.y += state.vy * dt;
  // înclinarea foarfecelor urmărește viteza verticală
  state.rot = Math.max(-28, Math.min(70, state.vy * 0.09));

  // stâlpii se mișcă spre stânga
  for (const p of state.pipes) p.x -= speed * dt;
  state.pipes = state.pipes.filter((p) => p.x > -POLE_W - 10);

  // pereche nouă când ultima e suficient de departe
  const last = state.pipes[state.pipes.length - 1];
  if (!last || last.x < W + 140 - SPACING) {
    spawnPipe(state, (last ? last.x : W) + SPACING, gap);
  }

  // puncte: o pereche trecută de foarfece valorează un punct
  for (const p of state.pipes) {
    if (!p.passed && p.x + POLE_W < SCISSORS_X - SCISSORS_R) {
      p.passed = true;
      state.score += 1;
      state.best = Math.max(state.best, state.score);
    }
  }

  // coliziuni
  if (state.y - SCISSORS_R <= 0) return end(state, 'ceiling');
  if (state.y + SCISSORS_R >= H - GROUND_H) return end(state, 'floor');
  for (const p of state.pipes) {
    if (collidesWithPipe(state.y, p)) return end(state, 'pole');
  }
  return state;
}

function end(state, why) {
  state.status = 'over';
  state.crashed = why;
  return state;
}

// cerc contra dreptunghiurile stâlpului de sus și celui de jos
export function collidesWithPipe(y, p) {
  const top = p.gapY - p.gap / 2;
  const bottom = p.gapY + p.gap / 2;
  const left = p.x;
  const right = p.x + POLE_W;
  return (
    circleRect(SCISSORS_X, y, SCISSORS_R, left, -10, right, top) ||
    circleRect(SCISSORS_X, y, SCISSORS_R, left, bottom, right, H + 10)
  );
}

function circleRect(cx, cy, r, x1, y1, x2, y2) {
  const nx = Math.max(x1, Math.min(cx, x2));
  const ny = Math.max(y1, Math.min(cy, y2));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

// jocul nou, cu aceeași pereche de stâlpi ca început
export function restart(prev) {
  const best = prev ? Math.max(prev.best, prev.score) : 0;
  const next = newGame(Date.now());
  next.best = best;
  return next;
}
