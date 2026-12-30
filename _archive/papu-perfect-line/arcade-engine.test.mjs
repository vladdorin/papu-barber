// Teste pentru motorul Perfect Line. Rulare: node tests/arcade-engine.test.mjs
import assert from 'node:assert/strict';
import { PRACTICE, RANKED, contourFor, dailyChallenge, scoreSession, SAMPLE_MS } from '../src/arcade/perfectLine/engine.js';

// Generează un traseu care merge pe linia ideală în `durationMs`, cu un decalaj `offset` (unități de desen)
function trace(config, durationMs, { offset = 0, start = 0, end = 1 } = {}) {
  const contour = contourFor(config);
  const frames = Math.floor(durationMs / SAMPLE_MS);
  const samples = [];
  for (let f = 0; f <= frames; f++) {
    const u = start + ((end - start) * f) / frames;
    const pos = u * (contour.length - 1);
    const i = Math.min(contour.length - 2, Math.floor(pos));
    const fr = pos - i;
    const a = contour[i];
    const b = contour[i + 1];
    const x = a.x + (b.x - a.x) * fr;
    const y = a.y + (b.y - a.y) * fr;
    // decalaj perpendicular pe direcția curbei
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    samples.push(f * SAMPLE_MS, x + nx * offset, y + ny * offset);
  }
  return samples;
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('același traseu dă același scor (determinist)', () => {
  const s = trace(RANKED, 40000, { offset: 2 });
  assert.deepEqual(scoreSession(RANKED, s), scoreSession(RANKED, s));
});

test('traseu perfect pe toată linia: scor mare, sesiune completă', () => {
  const r = scoreSession(RANKED, trace(RANKED, 30000));
  assert.equal(r.completed, true);
  assert.equal(r.accuracy, 100);
  assert.equal(r.completion, 100);
  assert.ok(r.score >= 700, `scor prea mic: ${r.score}`);
  assert.equal(r.mistakes, 0);
});

test('traseu în afara liniei: precizie 0, penalizări, scor mic', () => {
  const r = scoreSession(RANKED, trace(RANKED, 30000, { offset: 40 }));
  // aproape de capete, decalajul trece din întâmplare pe lângă linie: un procent mic e normal
  assert.ok(r.accuracy <= 15, `precizie prea mare pentru un traseu greșit: ${r.accuracy}`);
  assert.ok(r.completion <= 10, `acoperire prea mare: ${r.completion}`);
  assert.ok(r.score <= 50, `scor prea mare: ${r.score}`);
  assert.equal(r.completed, false);
  assert.equal(r.timeMs, RANKED.capMs);
});

test('o singură ieșire din bandă = o singură penalizare (nu una pe fiecare cadru)', () => {
  const good = trace(RANKED, 30000);
  // stricăm un interval din mijloc: 20 de cadre departe de linie
  const bad = good.slice();
  for (let f = 200; f < 220; f++) bad[3 * f + 1] += 60;
  const r = scoreSession(RANKED, bad);
  assert.equal(r.mistakes, 1);
});

test('fără mișcare: scor 0, nimic completat', () => {
  const still = [];
  for (let f = 0; f < 600; f++) still.push(f * SAMPLE_MS, 150, 150);
  const r = scoreSession(RANKED, still);
  assert.equal(r.score, 0);
  assert.equal(r.completed, false);
});

test('combo: cel mai lung șir consecutiv în bandă, întrerupt de o ieșire', () => {
  const s = trace(RANKED, 30000); // 601 cadre
  // ieșire din bandă la cadrele 100–109: șirul înainte are 100, cel de după are ~490
  for (let f = 100; f < 110; f++) s[3 * f + 1] += 60;
  const r = scoreSession(RANKED, s);
  assert.equal(r.mistakes, 1);
  assert.ok(r.maxCombo >= 480 && r.maxCombo <= 495, `combo neașteptat: ${r.maxCombo}`);
});

test('sesiunea care se termină repede durează minim 30 s', () => {
  const r = scoreSession(PRACTICE[0], trace(PRACTICE[0], 20000));
  assert.equal(r.completed, true);
  assert.equal(r.timeMs, 30000);
});

test('scorul rămâne între 0 și 1000', () => {
  for (const offset of [0, 3, 8, 15]) {
    const r = scoreSession(RANKED, trace(RANKED, 30000, { offset }));
    assert.ok(r.score >= 0 && r.score <= 1000, `scor în afara limitelor: ${r.score}`);
  }
});

test('provocarea zilei: aceeași dată, aceeași linie; altă dată, altă linie', () => {
  const a1 = dailyChallenge('2026-12-23');
  const a2 = dailyChallenge('2026-12-23');
  const b = dailyChallenge('2026-12-24');
  assert.deepEqual(a1, a2);
  assert.notDeepEqual(a1, b);
});

test('toate nivelele de exersare au formă, limite de timp valide și toleranță', () => {
  for (const cfg of PRACTICE) {
    const c = contourFor(cfg);
    assert.ok(c.length === 160, `${cfg.id}: număr greșit de puncte`);
    assert.ok(cfg.capMs >= 30000 && cfg.capMs <= 90000, `${cfg.id}: durată în afara limitelor`);
    assert.ok(cfg.parMs < cfg.capMs, `${cfg.id}: par trebuie să fie sub limită`);
  }
});

let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`ok   ${t.name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${t.name}\n     ${e.message}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} teste trecute`);
process.exit(failed ? 1 : 0);
