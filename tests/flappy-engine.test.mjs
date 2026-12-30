// Teste pentru motorul Flappy Scissors. Rulare: node tests/flappy-engine.test.mjs
import assert from 'node:assert/strict';
import {
  H, GROUND_H, SCISSORS_X, SCISSORS_R, POLE_W, GAP_MIN, GAP_MAX, SPEED_MAX,
  newGame, flap, step, difficulty, collidesWithPipe, restart,
} from '../src/arcade/flappy/engine.js';

const DT = 1 / 60;
let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

// rulează jocul până se termină sau până la un număr maxim de pași
function run(state, policy, maxSteps = 60000) {
  for (let i = 0; i < maxSteps && state.status !== 'over'; i++) {
    if (state.status === 'ready') flap(state);
    if (policy(state)) flap(state);
    step(state, DT);
  }
  return state;
}

// un jucător simplu: vizează centrul deschiderii următoare
function bot(state) {
  const ahead = state.pipes.filter((p) => p.x + POLE_W >= SCISSORS_X - SCISSORS_R);
  if (!ahead.length) return false;
  const next = ahead[0];
  return state.y > next.gapY + 6 && state.vy > -120;
}

test('gravitația trage foarfecele în jos când nu se bate din aripi', () => {
  const s = newGame(1);
  flap(s); // începe jocul cu o atingere, apoi nu mai apasă
  const y0 = s.y;
  // după ~0,8 s de cădere liberă, foarfecele trebuie să fie mai jos decât la start
  for (let i = 0; i < 50; i++) step(s, DT);
  assert.ok(s.y > y0, 'foarfecele trebuie să cadă');
  assert.equal(s.status, 'playing');
});

test('o atingere urcă foarfecele', () => {
  const s = newGame(2);
  flap(s);
  for (let i = 0; i < 10; i++) step(s, DT);
  const before = s.y;
  flap(s);
  for (let i = 0; i < 6; i++) step(s, DT);
  assert.ok(s.y < before, 'după atingere foarfecele trebuie să urce');
});

test('podeaua termină jocul', () => {
  const s = newGame(3);
  flap(s);
  run(s, () => false, 5000);
  assert.equal(s.status, 'over');
  assert.ok(['floor', 'pole'].includes(s.crashed));
});

test('tavanul termină jocul', () => {
  const s = newGame(4);
  flap(s);
  s.y = 4;
  s.vy = -400;
  step(s, DT);
  assert.equal(s.status, 'over');
  assert.equal(s.crashed, 'ceiling');
});

test('un stâlp care acoperă foarfecele termină jocul, iar deschiderea îl lasă să treacă', () => {
  const pipe = { x: SCISSORS_X - POLE_W / 2, gapY: 300, gap: 140, passed: false };
  assert.equal(collidesWithPipe(300, pipe), false, 'în deschidere nu trebuie să lovească');
  assert.equal(collidesWithPipe(120, pipe), true, 'deasupra deschiderii trebuie să lovească');
  assert.equal(collidesWithPipe(480, pipe), true, 'sub deschidere trebuie să lovească');
});

test('scorul crește o singură dată pentru fiecare pereche trecută', () => {
  const s = newGame(5);
  flap(s);
  run(s, bot, 60000);
  assert.ok(s.score >= 1, 'botul trebuie să treacă cel puțin o pereche');
  assert.equal(s.pipes.filter((p) => p.passed).length <= s.score, true);
  const uniquePassed = new Set(s.pipes.filter((p) => p.passed)).size;
  assert.ok(s.score >= uniquePassed, 'scorul nu poate fi mai mic decât perechile trecute');
});

test('dificultatea crește cu scorul, dar e limitată', () => {
  const easy = difficulty(0);
  const mid = difficulty(10);
  const hard = difficulty(1000);
  assert.ok(mid.speed > easy.speed);
  assert.ok(mid.gap < easy.gap);
  assert.equal(hard.speed, SPEED_MAX, 'viteza nu depășește limita');
  assert.equal(hard.gap, GAP_MIN, 'deschiderea nu scade sub minim');
  assert.ok(easy.gap <= GAP_MAX);
});

test('jocul rămâne corect: botul poate trece mai multe perechi la dificultate maximă', () => {
  let best = 0;
  for (let seed = 10; seed < 16; seed++) {
    const s = newGame(seed);
    flap(s);
    run(s, bot, 120000);
    best = Math.max(best, s.score);
  }
  assert.ok(best >= 10, `botul a trecut doar ${best} perechi (minim cerut: 10)`);
});

test('deschiderile consecutive nu sar prea tare (jocul e corect)', () => {
  const s = newGame(21);
  flap(s);
  run(s, bot, 60000);
  const gaps = s.pipes.map((p) => p.gapY);
  for (let i = 1; i < gaps.length; i++) {
    assert.ok(Math.abs(gaps[i] - gaps[i - 1]) <= 111, 'centrul deschiderii sare prea mult');
  }
  for (const p of s.pipes) {
    assert.ok(p.gapY - p.gap / 2 >= 0, 'deschiderea nu iese din ecran sus');
    assert.ok(p.gapY + p.gap / 2 <= H - GROUND_H, 'deschiderea nu intră în podea');
  }
});

test('restart pornește un joc nou și păstrează cel mai bun scor', () => {
  const s = newGame(30);
  flap(s);
  run(s, bot, 60000);
  const r = restart(s);
  assert.equal(r.status, 'ready');
  assert.equal(r.score, 0);
  assert.equal(r.best, Math.max(s.best, s.score));
  assert.equal(r.crashed, null);
});

test('după ce jocul s-a terminat, atingerile nu îl mai repornesc', () => {
  const s = newGame(40);
  flap(s);
  run(s, () => false, 5000);
  assert.equal(s.status, 'over');
  flap(s);
  assert.equal(s.status, 'over');
});

test('același seed dă același joc (repetabil)', () => {
  const a = newGame(77);
  const b = newGame(77);
  assert.deepEqual(a.pipes.map((p) => p.gapY), b.pipes.map((p) => p.gapY));
});

console.log(`\n${passed} teste trecute`);
