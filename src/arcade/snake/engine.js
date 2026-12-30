// Hair Snake: motorul jocului, fără desenare (testabil în Node).
// Tăietorul se mișcă pe o grilă; strânge smocuri de păr, iar dâra de păr din spatele lui crește.
// Mișcarea e pe pași (o celulă pe pas); desenarea interpolează între pași, deci arată fluid.

export const COLS = 15;
export const ROWS = 21;
export const START_LEN = 3;
export const GOLD_EVERY = 7; // la fiecare al 7-lea smoc apare un smoc auriu
export const GOLD_TTL = 6; // secunde până dispare smocul auriu
export const GOLD_POINTS = 5;
export const STEP_START = 0.17; // secunde pe pas la început
export const STEP_MIN = 0.075; // cel mai rapid
export const STEP_DROP = 0.0045; // cât scade pasul la fiecare smoc

export const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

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

export function stepFor(tufts) {
  return Math.max(STEP_MIN, STEP_START - STEP_DROP * tufts);
}

export function newGame(seed = Date.now()) {
  const x = Math.floor(COLS / 2);
  const y = Math.floor(ROWS * 0.62);
  const snake = [];
  for (let i = 0; i < START_LEN; i++) snake.push({ x, y: y + i });
  const s = {
    seed,
    rng: mulberry32(seed),
    status: 'ready', // ready | playing | paused | over
    snake,
    from: snake.map((c) => ({ ...c })), // pozițiile de la pasul anterior (pentru animație)
    dir: 'up',
    queue: [], // întoarceri cerute, aplicate câte una pe pas (max. 2 în așteptare)
    acc: 0,
    t: 0, // timp de joc (fără pauze)
    tufts: 0,
    golden: 0,
    food: null,
    gold: null, // { x, y, ttl }
    win: false,
    deathBy: null, // 'wall' | 'self'
  };
  s.food = spawn(s);
  return s;
}

export function restart(prev) {
  return newGame((prev?.seed ?? Date.now()) + 1);
}

export function score(s) {
  return s.tufts + GOLD_POINTS * s.golden;
}

export function isFree(s, x, y) {
  if (s.snake.some((c) => c.x === x && c.y === y)) return false;
  if (s.food && s.food.x === x && s.food.y === y) return false;
  if (s.gold && s.gold.x === x && s.gold.y === y) return false;
  return true;
}

// O celulă liberă aleasă cu generatorul jocului (null dacă tabla e plină)
function spawn(s) {
  const free = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (isFree(s, x, y)) free.push({ x, y });
  if (!free.length) return null;
  return free[Math.floor(s.rng() * free.length)];
}

// Cere o întoarcere. Nu se poate întoarce pe loc (180°). Primul gest pornește jocul.
export function turn(s, d) {
  if (!DIRS[d] || s.status === 'over' || s.status === 'paused') return false;
  const base = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
  if (s.status === 'ready') {
    // la start, tăietorul merge în sus; în jos ar intra în propria dâră
    if (d === OPPOSITE[s.dir]) return false;
    s.status = 'playing';
    if (d !== s.dir) s.queue.push(d);
    return true;
  }
  if (d === base || d === OPPOSITE[base]) return false;
  if (s.queue.length >= 2) return false;
  s.queue.push(d);
  return true;
}

export function start(s) {
  if (s.status === 'ready') s.status = 'playing';
}

export function pause(s) {
  if (s.status === 'playing') s.status = 'paused';
}

export function resume(s) {
  if (s.status === 'paused') s.status = 'playing';
}

// Avansează timpul. Întoarce evenimentele pasului: 'eat', 'gold', 'goldGone', 'faster', 'die', 'win'
export function step(s, dt) {
  const events = [];
  if (s.status !== 'playing') return events;
  s.t += dt;
  if (s.gold) {
    s.gold.ttl -= dt;
    if (s.gold.ttl <= 0) {
      s.gold = null;
      events.push('goldGone');
    }
  }
  s.acc += dt;
  let guard = 0;
  while (s.status === 'playing' && s.acc >= stepFor(s.tufts) && guard++ < 8) {
    s.acc -= stepFor(s.tufts);
    advance(s, events);
  }
  return events;
}

function advance(s, events) {
  if (s.queue.length) s.dir = s.queue.shift();
  const v = DIRS[s.dir];
  const head = s.snake[0];
  const next = { x: head.x + v.x, y: head.y + v.y };

  if (next.x < 0 || next.y < 0 || next.x >= COLS || next.y >= ROWS) return die(s, events, 'wall');

  const eatsFood = s.food && s.food.x === next.x && s.food.y === next.y;
  const eatsGold = s.gold && s.gold.x === next.x && s.gold.y === next.y;
  const grows = eatsFood || eatsGold;
  // coada se mută din loc, deci celula ei devine liberă (doar dacă nu creștem)
  const body = grows ? s.snake : s.snake.slice(0, -1);
  if (body.some((c) => c.x === next.x && c.y === next.y)) return die(s, events, 'self');

  const old = s.snake;
  s.snake = [next, ...(grows ? old : old.slice(0, -1))];
  s.from = s.snake.map((_, i) => ({ ...(old[i] ?? old[old.length - 1]) }));

  if (eatsFood) {
    const before = stepFor(s.tufts);
    s.tufts += 1;
    events.push('eat');
    if (stepFor(s.tufts) < before && s.tufts % 5 === 0) events.push('faster');
    s.food = spawn(s);
    if (s.tufts % GOLD_EVERY === 0 && !s.gold) {
      const g = spawn(s);
      if (g) s.gold = { ...g, ttl: GOLD_TTL };
    }
  }
  if (eatsGold) {
    s.golden += 1;
    s.gold = null;
    events.push('gold');
  }
  if (!s.food && !s.gold) {
    s.status = 'over';
    s.win = true;
    events.push('win');
  }
}

function die(s, events, by) {
  s.status = 'over';
  s.deathBy = by;
  s.from = s.snake.map((c) => ({ ...c }));
  s.acc = 0;
  events.push('die');
}

// Poziția desenată a segmentului i, între pasul anterior și cel curent (0..1)
export function progress(s) {
  if (s.status !== 'playing') return 1;
  return Math.min(1, s.acc / stepFor(s.tufts));
}

export function segmentAt(s, i, p) {
  const a = s.from[i] ?? s.snake[i];
  const b = s.snake[i];
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
}
