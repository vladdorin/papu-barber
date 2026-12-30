// Teste pentru disponibilitatea cu mod smart. Rulare: node tests/slots-smart.test.mjs
import assert from 'node:assert/strict';
import { buildSlots, isAdjacentStart } from '../src/slots.js';

const DAY = '2030-06-03'; // luni
const weeklyHours = [{ weekday: 1, closed: false, open_time: '10:00', close_time: '13:00' }];
const now = new Date(2030, 0, 1);
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const range = (a, b) => ({ starts_at: new Date(2030, 5, 3, ...a).toISOString(), ends_at: new Date(2030, 5, 3, ...b).toISOString() });
const run = (durationMin, bookedRanges, smart) =>
  buildSlots({ dateStr: DAY, durationMin, weeklyHours, blockedDays: new Set(), bookedRanges, now, smart, minServiceMin: 15 }).map(hhmm);

const tests = [];
const t = (name, fn) => tests.push([name, fn]);

t('fără programări, modul standard păstrează toate sloturile', () => {
  const s = run(45, [], false);
  assert.equal(s[0], '10:00');
  assert.equal(s.at(-1), '12:15');
});

t('smart: fără programări, toate sloturile rămân (golurile sunt mari)', () => {
  assert.deepEqual(run(45, [], true), run(45, [], false));
});

t('smart: lipit de o programare (10:00-10:45) rămâne 10:45', () => {
  const s = run(45, [range([10, 0], [10, 45])], true);
  assert.ok(s.includes('10:45'));
});

t('smart: taie startul care lasă 10 min libere înainte', () => {
  // programare 10:00-10:50: startul 11:00 ar lăsa 10 min libere (sub 15) => exclus în smart, nu și în standard
  const bookings = [range([10, 0], [10, 50])];
  assert.ok(run(15, bookings, false).includes('11:00'));
  const smart = run(15, bookings, true);
  assert.equal(smart.includes('11:00'), false);
  assert.ok(smart.includes('11:15'));
});

t('smart: păstrează 11:30 și 11:45 după două programări', () => {
  const bookings = [range([10, 0], [10, 45]), range([11, 0], [11, 30])];
  const smart = run(30, bookings, true);
  assert.ok(smart.includes('11:30'));
  assert.ok(smart.includes('11:45'));
});

t('smart: un fragment de 15 min înainte e permis (>= cel mai scurt serviciu)', () => {
  const bookings = [range([10, 0], [10, 30])];
  const smart = run(30, bookings, true);
  assert.ok(smart.includes('10:45'));
});

t('smart: fragment de 0 înainte e permis chiar dacă serviciul e lung', () => {
  const bookings = [range([10, 0], [10, 45])];
  const smart = run(60, bookings, true);
  assert.ok(smart.includes('10:45'));
});

t('isAdjacentStart: true doar când o programare se termină exact la ora dată', () => {
  const bookings = [range([10, 0], [10, 45])];
  assert.equal(isAdjacentStart(new Date(2030, 5, 3, 10, 45), bookings), true);
  assert.equal(isAdjacentStart(new Date(2030, 5, 3, 11, 0), bookings), false);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log('ok  ', name);
  } catch (e) {
    failed++;
    console.log('FAIL', name, '\n   ', e.message);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} teste trecute`);
process.exit(failed ? 1 : 0);
