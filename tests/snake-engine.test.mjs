// Teste pentru motorul Hair Snake. Rulare: node tests/snake-engine.test.mjs
import assert from 'node:assert/strict';
import * as E from '../src/arcade/snake/engine.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// face exact n pași de grilă
function steps(s, n) {
  const ev = [];
  for (let i = 0; i < n && s.status === 'playing'; i++) ev.push(...E.step(s, E.stepFor(s.tufts) + 1e-9));
  return ev;
}

test('pornește la primul gest și merge în sus', () => {
  const s = E.newGame(1);
  assert.equal(s.status, 'ready');
  assert.equal(E.turn(s, 'up'), true);
  assert.equal(s.status, 'playing');
  const y0 = s.snake[0].y;
  steps(s, 1);
  assert.equal(s.snake[0].y, y0 - 1);
  assert.equal(s.snake.length, E.START_LEN);
});

test('nu se poate întoarce la 180° și nici înainte de start în jos', () => {
  const s = E.newGame(2);
  assert.equal(E.turn(s, 'down'), false);
  assert.equal(s.status, 'ready');
  E.turn(s, 'up');
  assert.equal(E.turn(s, 'down'), false);
  assert.equal(E.turn(s, 'left'), true);
  assert.equal(E.turn(s, 'right'), false, 'opusul ultimei întoarceri din coadă');
});

test('coada de întoarceri: două întoarceri rapide se aplică pe pași diferiți', () => {
  const s = E.newGame(3);
  E.turn(s, 'up');
  E.turn(s, 'left');
  E.turn(s, 'down');
  assert.deepEqual(s.queue, ['left', 'down']);
  const h = { ...s.snake[0] };
  steps(s, 1);
  assert.deepEqual(s.snake[0], { x: h.x - 1, y: h.y });
  steps(s, 1);
  assert.deepEqual(s.snake[0], { x: h.x - 1, y: h.y + 1 });
});

test('mâncarea crește dâra și grăbește jocul', () => {
  const s = E.newGame(4);
  E.turn(s, 'up');
  const head = s.snake[0];
  s.food = { x: head.x, y: head.y - 1 };
  const before = E.stepFor(s.tufts);
  const ev = steps(s, 1);
  assert.ok(ev.includes('eat'));
  assert.equal(s.tufts, 1);
  assert.equal(s.snake.length, E.START_LEN + 1);
  assert.ok(E.stepFor(s.tufts) < before);
  assert.ok(s.food && E.isFree({ ...s, food: null }, s.food.x, s.food.y), 'mâncarea nouă e pe o celulă liberă');
});

test('peretele și propria dâră termină jocul', () => {
  const w = E.newGame(5);
  E.turn(w, 'up');
  w.food = { x: 0, y: 0 };
  const ev = steps(w, E.ROWS + 2);
  assert.ok(ev.includes('die'));
  assert.equal(w.deathBy, 'wall');

  const s = E.newGame(6);
  // dâră lungă pliată: sus, stânga, jos, dreapta => se lovește de ea
  s.snake = [{ x: 7, y: 10 }, { x: 7, y: 11 }, { x: 7, y: 12 }, { x: 7, y: 13 }, { x: 7, y: 14 }];
  s.from = s.snake.map((c) => ({ ...c }));
  s.food = { x: 0, y: 0 };
  E.turn(s, 'up');
  steps(s, 1);
  E.turn(s, 'left');
  steps(s, 1);
  E.turn(s, 'down');
  steps(s, 1);
  E.turn(s, 'right');
  steps(s, 1);
  assert.equal(s.status, 'over');
  assert.equal(s.deathBy, 'self');
});

test('poate intra în celula pe care coada tocmai o eliberează', () => {
  const s = E.newGame(7);
  s.snake = [{ x: 5, y: 5 }, { x: 5, y: 6 }, { x: 6, y: 6 }, { x: 6, y: 5 }];
  s.from = s.snake.map((c) => ({ ...c }));
  s.dir = 'up';
  s.food = { x: 0, y: 0 };
  s.status = 'playing';
  E.turn(s, 'right'); // capul intră în (6,5), unde e acum coada
  steps(s, 1);
  assert.equal(s.status, 'playing');
  assert.deepEqual(s.snake[0], { x: 6, y: 5 });
});

test('smocul auriu apare la fiecare al 7-lea smoc, valorează 5 și dispare după 6 s', () => {
  const s = E.newGame(8);
  E.turn(s, 'up');
  s.tufts = E.GOLD_EVERY - 1;
  const head = s.snake[0];
  s.food = { x: head.x, y: head.y - 1 };
  steps(s, 1);
  assert.ok(s.gold, 'smocul auriu a apărut');
  assert.equal(s.gold.ttl, E.GOLD_TTL);
  const ev = [];
  s.food = { x: 0, y: 0 };
  // ține capul departe de smocul auriu: îl mutăm într-un colț
  s.gold.x = E.COLS - 1;
  s.gold.y = E.ROWS - 1;
  for (let i = 0; i < 7 * 60 && s.status === 'playing'; i++) {
    ev.push(...E.step(s, 1 / 60));
    if (s.snake[0].y <= 2 && s.queue.length === 0) E.turn(s, s.dir === 'up' ? 'right' : 'down');
    if (s.status !== 'playing') break;
  }
  assert.ok(ev.includes('goldGone') || s.status === 'over');

  const g = E.newGame(9);
  E.turn(g, 'up');
  const h = g.snake[0];
  g.gold = { x: h.x, y: h.y - 1, ttl: 5 };
  steps(g, 1);
  assert.equal(g.golden, 1);
  assert.equal(E.score(g), E.GOLD_POINTS);
});

test('pauza oprește timpul și mișcarea', () => {
  const s = E.newGame(10);
  E.turn(s, 'up');
  E.pause(s);
  const h = { ...s.snake[0] };
  const t = s.t;
  E.step(s, 1);
  assert.deepEqual(s.snake[0], h);
  assert.equal(s.t, t);
  assert.equal(E.turn(s, 'left'), false, 'în pauză nu se întoarce');
  E.resume(s);
  assert.equal(s.status, 'playing');
});

test('viteza: de la 0,17 s pe pas până la minimul de 0,075 s', () => {
  assert.equal(E.stepFor(0), E.STEP_START);
  assert.ok(E.stepFor(10) < E.stepFor(5));
  assert.equal(E.stepFor(100), E.STEP_MIN);
});

test('interpolarea: segmentele merg lin între celule', () => {
  const s = E.newGame(11);
  E.turn(s, 'up');
  steps(s, 1);
  const half = E.segmentAt(s, 0, 0.5);
  assert.equal(half.x, s.snake[0].x);
  assert.equal(half.y, s.snake[0].y + 0.5);
});

test('aceeași sămânță dă aceleași smocuri (joc reproductibil)', () => {
  const a = E.newGame(42);
  const b = E.newGame(42);
  assert.deepEqual(a.food, b.food);
});

test('plauzibilitate: un joc simulat respectă limitele verificate pe server', () => {
  // un jucător „perfect” care merge mereu spre smoc; verificăm limitele din migration-15
  const s = E.newGame(123);
  E.turn(s, 'up');
  for (let i = 0; i < 60 * 240 && s.status === 'playing'; i++) {
    const h = s.snake[0];
    const target = s.gold ?? s.food;
    if (target && s.queue.length === 0) {
      const want = target.x < h.x ? 'left' : target.x > h.x ? 'right' : target.y < h.y ? 'up' : 'down';
      E.turn(s, want);
    }
    E.step(s, 1 / 60);
  }
  const sec = s.t;
  assert.ok(s.tufts <= Math.ceil(sec * 14) + 3, `smocuri ${s.tufts} în ${sec.toFixed(1)} s`);
  assert.ok(s.golden <= Math.floor(s.tufts / E.GOLD_EVERY) + 1);
  assert.equal(E.score(s), s.tufts + 5 * s.golden);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log('ok -', name);
  } catch (e) {
    failed++;
    console.log('FAIL -', name, '\n   ', e.message);
  }
}
console.log(failed ? `${failed} teste picate` : `${tests.length}/${tests.length} teste trecute`);
process.exit(failed ? 1 : 0);
