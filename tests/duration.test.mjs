// Teste pentru orele eliberate când Papu scurtează o programare. Rulare: node tests/duration.test.mjs
import assert from 'node:assert/strict';
import { buildSlots, formatTime } from '../src/slots.js';

const at = (h, m = 0) => new Date(2027, 0, 5, h, m).toISOString();
const range = (h1, m1, h2, m2, external) => ({ starts_at: at(h1, m1), ends_at: at(h2, m2), external });
const slots = (bookedRanges, durationMin, smart = false) =>
  buildSlots({ dateStr: '2027-01-05', durationMin, smart, weeklyHours: [{ weekday: 2, open_time: '10:00', close_time: '12:00' }], blockedDays: new Set(), bookedRanges, now: new Date(2027, 0, 4) }).map(formatTime);

const tests = [
  ['45 → 20 min: apare ora 10:20, exact după tunsoare', () => {
    assert.ok(!slots([range(10, 0, 10, 45)], 45).includes('10:20'));
    assert.equal(slots([range(10, 0, 10, 20)], 45)[0], '10:20');
    assert.equal(slots([range(10, 0, 10, 20)], 45, true)[0], '10:20');
  }],
  ['smart: ora lipită rămâne chiar dacă lasă câteva minute până la următoarea', () => {
    assert.deepEqual(slots([range(10, 0, 10, 20), range(10, 45, 12, 0)], 15, true), ['10:20']);
  }],
  ['nu se suprapune cu programarea următoare', () => {
    assert.deepEqual(slots([range(10, 0, 10, 20), range(10, 45, 12, 0)], 45), []);
  }],
  ['evenimentele personale din Google nu adaugă ore ciudate', () => {
    assert.ok(!slots([range(10, 0, 10, 20, true)], 45).includes('10:20'));
  }],
  ['programările obișnuite: aceleași ore din 15 în 15, fără dubluri', () => {
    assert.deepEqual(slots([range(10, 0, 10, 45)], 45), ['10:45', '11:00', '11:15']);
  }],
];
let failed = 0;
for (const [name, fn] of tests) { try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, e.message); } }
if (failed) process.exit(1);
