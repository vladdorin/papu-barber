// Teste pentru limita de programări în avans. Rulare: node tests/horizon.test.mjs
import assert from 'node:assert/strict';
import { beyondHorizon, lastBookableDay, monthsUntil } from '../src/slots.js';

const wed = new Date(2026, 11, 30, 15, 20); // miercuri, 30 decembrie 2026, după-amiaza
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

t('fără limită: nicio zi nu e după limită', () => {
  assert.equal(lastBookableDay(null, wed), null);
  assert.equal(beyondHorizon('2027-06-01', null, wed), false);
});
t('2 săptămâni = azi + 13 zile', () => {
  const last = lastBookableDay(2, wed);
  assert.deepEqual([last.getFullYear(), last.getMonth(), last.getDate()], [2027, 0, 12]);
  assert.equal(beyondHorizon('2027-01-12', 2, wed), false);
  assert.equal(beyondHorizon('2027-01-13', 2, wed), true);
  assert.equal(beyondHorizon('2026-12-30', 2, wed), false);
});
t('o săptămână trece corect peste schimbarea de lună și an', () => {
  const last = lastBookableDay(1, wed);
  assert.deepEqual([last.getFullYear(), last.getMonth(), last.getDate()], [2027, 0, 5]);
});
t('luni de calendar: până la ultima zi, altfel valoarea implicită', () => {
  assert.equal(monthsUntil(null, 2, wed), 2);
  assert.equal(monthsUntil(lastBookableDay(1, wed), 2, wed), 1); // ianuarie
  assert.equal(monthsUntil(new Date(2026, 11, 31), 2, wed), 0);
  assert.equal(monthsUntil(lastBookableDay(8, wed), 2, wed), 2); // 23 februarie
});
t('trecerea la ora de vară nu mută ziua', () => {
  const sat = new Date(2027, 2, 27, 9, 0); // sâmbătă înainte de ora de vară (28 martie)
  const last = lastBookableDay(1, sat);
  assert.deepEqual([last.getMonth(), last.getDate()], [3, 2]);
});

t('până la o dată: inclusiv ziua aleasă', () => {
  const h = { weeks: null, until: '2027-01-20' };
  const last = lastBookableDay(h, wed);
  assert.deepEqual([last.getFullYear(), last.getMonth(), last.getDate()], [2027, 0, 20]);
  assert.equal(beyondHorizon('2027-01-20', h, wed), false);
  assert.equal(beyondHorizon('2027-01-21', h, wed), true);
});
t('data aleasă azi încă se aplică', () => {
  assert.equal(beyondHorizon('2026-12-31', { until: '2026-12-30' }, wed), true);
  assert.equal(beyondHorizon('2026-12-30', { until: '2026-12-30' }, wed), false);
});
t('după ce data a trecut, revine limita standard de 2 săptămâni', () => {
  const h = { weeks: null, until: '2026-12-24' };
  assert.equal(beyondHorizon('2027-01-12', h, wed), false);
  assert.equal(beyondHorizon('2027-01-13', h, wed), true);
});
t('obiect cu săptămâni = același lucru ca numărul', () => {
  assert.equal(beyondHorizon('2027-01-13', { weeks: 2, until: null }, wed), true);
  assert.equal(beyondHorizon('2027-01-12', { weeks: 2, until: null }, wed), false);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n', e.message); }
}
if (failed) process.exit(1);
