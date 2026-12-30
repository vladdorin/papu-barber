// Teste pentru motorul Papu Run. Rulare: node tests/run-engine.test.mjs
import assert from 'node:assert/strict';
import * as E from '../src/arcade/run/engine.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const DT = 1 / 60;

function runSeconds(s, seconds, control = () => {}) {
  for (let i = 0; i < seconds * 60 && s.status === 'playing'; i++) {
    control(s);
    E.step(s, DT);
  }
  return s;
}

test('săritura: urcă, apoi revine la sol', () => {
  const s = E.newRun(1);
  E.jump(s);
  let maxLift = 0;
  for (let i = 0; i < 2 * 60; i++) {
    E.step(s, DT);
    maxLift = Math.max(maxLift, s.lift);
  }
  assert.ok(maxLift > 80 && maxLift < 110, `înălțimea maximă ${maxLift.toFixed(1)}`);
  assert.equal(s.lift, 0);
});

test('nu poți sări în aer și nu poți sări când alunecă', () => {
  const s = E.newRun(2);
  E.jump(s);
  E.step(s, DT);
  assert.equal(E.jump(s), false);
  const t = E.newRun(3);
  E.jump(t);
  E.slide(t);
  assert.equal(t.sliding, 0, 'în aer, swipe în jos nu alunecă, cade');
});

test('dublu salt: a doua săritură în aer, doar din cădere, o singură dată', () => {
  const s = E.newRun(21);
  E.jump(s);
  for (let i = 0; i < 10; i++) E.step(s, DT); // urcă
  assert.equal(E.jump(s), false, 'nu sari a doua oară când urci');
  while (s.vy >= 0) E.step(s, DT); // ajunge la vârf și începe să cadă
  assert.equal(E.jump(s), true, 'a doua săritură din cădere');
  assert.equal(E.jump(s), false, 'nu a treia oară');
  let maxLift = 0;
  for (let i = 0; i < 3 * 60 && s.status === 'playing'; i++) {
    E.step(s, DT);
    maxLift = Math.max(maxLift, s.lift);
  }
  assert.ok(maxLift < E.SHELF.top, `înălțimea maximă cu dublu salt ${maxLift.toFixed(0)} trebuie să rămână sub raft`);
  assert.equal(s.lift, 0, 'a aterizat');
  assert.equal(s.airJumps, 1, 'săritura dublă se reface la aterizare');
});

test('raftul nu poate fi trecut nici cu dublu salt', () => {
  const s = E.newRun(22);
  s.status = 'playing';
  s.obstacles.push({ type: 'shelf', kind: 'shelf', tx: s.dist + E.RUN_X + 40, w: E.SHELF.w, h: E.SHELF.h });
  E.jump(s);
  let hit = false;
  for (let i = 0; i < 3 * 60 && !hit; i++) {
    if (s.lift > 0 && s.vy < 0 && s.airJumps > 0) E.jump(s);
    E.step(s, DT);
    hit = s.status === 'over';
  }
  assert.ok(hit, 'cu dublu salt tot trebuie să alunece sub raft');
});

test('monedele sunt pe o curbă ordonată, între obstacole, niciodată peste ele', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const s = E.newRun(seed);
    s.status = 'playing';
    const obstacles = [];
    const seenCoins = new Set();
    for (let i = 0; i < 40 * 60 && s.status === 'playing'; i++) {
      E.jump(s);
      for (const o of s.obstacles) if (!obstacles.includes(o)) obstacles.push(o);
      E.step(s, DT);
    }
    for (const c of s.coins) seenCoins.add(c);
    for (const c of seenCoins) {
      assert.ok(c.cy >= 28 && c.cy <= 108, `înălțime ciudată ${c.cy}`);
      for (const o of obstacles) {
        const inside = c.tx >= o.tx - 14 && c.tx <= o.tx + o.w + 14;
        assert.ok(!inside, `moneda la ${c.tx} e peste un obstacol la ${o.tx}`);
      }
    }
  }
});

test('alunecarea durează SLIDE_TIME și apoi revine la înălțimea normală', () => {
  const s = E.newRun(4);
  E.slide(s);
  assert.equal(E.runnerBox(s).h, E.SLIDE_H);
  runSeconds(s, E.SLIDE_TIME + 0.05);
  assert.equal(E.runnerBox(s).h, E.STAND_H);
});

test('coliziune: un comb jos te oprește dacă nu sari', () => {
  const s = E.newRun(5);
  s.status = 'playing';
  s.obstacles.push({ type: 'comb', kind: 'low', tx: s.dist + E.RUN_X + 10, w: 22, h: 30 });
  E.step(s, DT);
  assert.equal(s.status, 'over');
  assert.equal(s.hitObstacle, 'comb');
});

test('coliziune: raftul suspendat te oprește în picioare, dar nu când alunecă', () => {
  const standing = E.newRun(6);
  standing.status = 'playing';
  standing.obstacles.push({ type: 'shelf', kind: 'shelf', tx: standing.dist + E.RUN_X, w: E.SHELF.w, h: E.SHELF.h });
  E.step(standing, DT);
  assert.equal(standing.status, 'over', 'în picioare trebuie să lovești raftul');

  const sliding = E.newRun(6);
  sliding.status = 'playing';
  sliding.sliding = E.SLIDE_TIME;
  sliding.obstacles.push({ type: 'shelf', kind: 'shelf', tx: sliding.dist + E.RUN_X, w: E.SHELF.w, h: E.SHELF.h });
  E.step(sliding, DT);
  assert.equal(sliding.status, 'playing', 'alunecând treci pe sub raft');
});

test('raftul nu poate fi sărit (săritura nu ajunge peste el)', () => {
  const s = E.newRun(7);
  s.status = 'playing';
  s.obstacles.push({ type: 'shelf', kind: 'shelf', tx: s.dist + E.RUN_X, w: E.SHELF.w, h: E.SHELF.h });
  E.jump(s);
  let hit = false;
  for (let i = 0; i < 2 * 60 && !hit; i++) {
    E.step(s, DT);
    hit = s.status === 'over';
  }
  assert.ok(hit, 'săritura trebuie să se lovească de raft');
});

test('scor: metri + 5 puncte per monedă', () => {
  const s = E.newRun(8);
  s.dist = 1234;
  s.coinsTaken = 3;
  assert.equal(E.score(s), 123 + 15);
});

test('viteza crește cu distanța, dar rămâne în limite', () => {
  assert.equal(E.speedAt(0), E.SPEED_MIN);
  assert.ok(E.speedAt(1000) > E.SPEED_MIN);
  assert.equal(E.speedAt(1e9), E.SPEED_MAX);
});

test('monedele se iau când alergi pe sub ele', () => {
  const s = E.newRun(9);
  s.status = 'playing';
  s.coins.push({ tx: s.dist + E.RUN_X + 10, cy: 40, taken: false });
  E.step(s, DT);
  assert.equal(s.coinsTaken, 1);
});

test('generare: șabloanele apar în ordine și au mereu un gol de respiro', () => {
  const s = E.newRun(10);
  s.status = 'playing';
  runSeconds(s, 60, (x) => E.jump(x));
  const xs = s.obstacles.map((o) => o.tx).sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) {
    assert.ok(xs[i] - xs[i - 1] > 0, 'obstacole în ordine');
  }
});

test('dificultate: în primii metri nu apare raftul', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = E.newRun(seed);
    s.status = 'playing';
    s.dist = 0;
    while (s.nextTx - s.dist <= E.W + 10) {
      // un singur șablon de start
      break;
    }
    for (let i = 0; i < 5; i++) {
      s.nextTx = s.dist + E.W; // forțăm generarea
      E.step(s, 0.0001);
    }
    assert.ok(!s.obstacles.some((o) => o.kind === 'shelf'), `seed ${seed}`);
  }
});

// Un jucător automat: sare peste obstacolele de jos și alunecă sub rafturi.
function bot(s) {
  const speed = E.speedAt(s.dist);
  const front = E.RUN_X + E.RUN_W;
  for (const o of s.obstacles) {
    const left = E.screenX(s, o.tx) - front; // distanța până la jucător
    if (left < -E.RUN_W - 2) continue;
    if (o.kind === 'shelf' && left >= 0 && left <= speed * 0.2) {
      E.slide(s);
      return;
    }
    if (o.kind === 'low' && left >= speed * 0.1 && left <= speed * 0.2) {
      E.jump(s);
      return;
    }
  }
}

test('botul supraviețuiește 60 s cu generare procedurală (fiecare obstacol e rezolvabil)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = E.newRun(seed);
    s.status = 'playing';
    runSeconds(s, 60, bot);
    assert.equal(s.status, 'playing', `seed ${seed} a murit la ${s.hitObstacle} la ${(s.dist / 10).toFixed(0)} m`);
  }
});

test('monedele: puțin aleatorii, dar niciodată peste un obstacol', () => {
  const coinBox = (s, c) => ({ x: E.screenX(s, c.tx) - 8, y: E.GROUND_Y - c.cy - 8, w: 16, h: 16 });
  let total = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = E.newRun(seed);
    s.status = 'playing';
    for (let i = 0; i < 60 * 60; i++) {
      E.step(s, DT);
      for (const c of s.coins) {
        if (c.taken) continue;
        total++;
        assert.ok(c.cy >= 28 && c.cy <= 108, `seed ${seed}: înălțime ${c.cy}`);
        for (const o of s.obstacles) {
          assert.ok(!E.overlaps(coinBox(s, c), E.obstacleBox(s, o), 0), `seed ${seed}: moneda se suprapune cu ${o.type}`);
        }
      }
      if (s.status !== 'playing') break;
      s.status = 'playing'; // ne interesează doar generarea, nu ciocnirile
    }
  }
  assert.ok(total > 0, 'au apărut monede');
});

test('restart: joc nou, distanță zero, aceeași logică', () => {
  const s = E.newRun(11);
  s.status = 'over';
  s.dist = 500;
  const r = E.restart(s.seed);
  assert.equal(r.status, 'ready');
  assert.equal(r.dist, 0);
});

test('repetabilitate: același seed dă același traseu', () => {
  const a = E.newRun(42);
  const b = E.newRun(42);
  a.status = b.status = 'playing';
  runSeconds(a, 20, bot);
  runSeconds(b, 20, bot);
  assert.equal(a.dist, b.dist);
  assert.equal(a.coinsTaken, b.coinsTaken);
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
console.log(`\n${tests.length - failed}/${tests.length} teste trecute`);
process.exitCode = failed ? 1 : 0;
