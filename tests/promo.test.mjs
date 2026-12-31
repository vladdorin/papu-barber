// Teste pentru promoții. Rulare: node tests/promo.test.mjs
import assert from 'node:assert/strict';
import { autoMessage, dealFor, limitsText, periodText, promoState, quickRange } from '../src/promo.js';
import { isBirthday, isUnder } from '../src/dates.js';

const tests = [];
const t = (name, fn) => tests.push([name, fn]);
const tuns = { id: 's1', price_ron: 65 };
const P = (o) => ({ audience: 'all', kind: 'percent', value: 20, from_day: '2027-01-04', to_day: '2027-01-10', ...o });
const at = (d, h, m = 0) => new Date(2027, 0, d, h, m);

t('procent și sumă', () => {
  assert.equal(dealFor([P()], tuns, at(4, 10)).price, 52);
  assert.equal(dealFor([P({ kind: 'amount', value: 15 })], tuns, at(4, 10)).price, 50);
  assert.equal(dealFor([P({ kind: 'amount', value: 100 })], tuns, at(4, 10)).price, 0);
});
t('în afara perioadei, a serviciului, a zilei sau a orei: nimic', () => {
  assert.equal(dealFor([P()], tuns, at(11, 10)), null);
  assert.equal(dealFor([P({ service_ids: ['s2'] })], tuns, at(4, 10)), null);
  assert.equal(dealFor([P({ weekdays: [2] })], tuns, at(4, 10)), null);
  assert.equal(dealFor([P({ hour_from: '10:00:00', hour_to: '14:00:00' })], tuns, at(4, 14)), null);
  assert.equal(dealFor([P({ hour_from: '10:00:00', hour_to: '14:00:00' })], tuns, at(4, 13, 45)).price, 52);
});
t('reducerile nu se adună, cadoul se adaugă', () => {
  const d = dealFor([P(), P({ value: 10 }), P({ kind: 'gift', gift: 'ceară' })], tuns, at(4, 10));
  assert.deepEqual([d.price, d.label], [52, '20% reducere + Gratis: ceară']);
});
t('doar cadou: prețul rămâne', () => assert.equal(dealFor([P({ kind: 'gift', gift: 'ceară' })], tuns, at(4, 10)).price, 65));
t('perioade', () => {
  assert.equal(periodText('2027-01-04', '2027-01-10'), '4–10 ianuarie');
  assert.equal(periodText('2026-12-29', '2027-01-03'), '29 decembrie – 3 ianuarie');
  assert.deepEqual(quickRange('weekend', new Date(2026, 11, 31)), { from_day: '2027-01-02', to_day: '2027-01-03' });
  assert.deepEqual(quickRange('month', new Date(2026, 11, 31)), { from_day: '2026-12-31', to_day: '2026-12-31' });
});
t('starea', () => {
  const now = new Date(2027, 0, 5);
  assert.deepEqual([P({ active: true }), P({ active: false }), P({ active: true, from_day: '2027-01-06' }), P({ active: true, to_day: '2027-01-04' })].map((p) => promoState(p, now)), ['on', 'stopped', 'planned', 'ended']);
});
t('mesajul', () => {
  assert.equal(limitsText({ weekdays: [4, 2], hour_from: '10:00', hour_to: '14:00' }), 'marțea și joia, între 10:00 și 14:00');
  assert.equal(autoMessage(P()), 'La Papu ai 20% reducere, 4–10 ianuarie. Programează-te din aplicație.');
  assert.ok(autoMessage(P({ kind: 'gift', gift: 'x'.repeat(60), weekdays: [0, 1, 2, 3, 4, 5, 6], hour_from: '10:00', hour_to: '14:00' })).length <= 180);
});
t('sub 16 ani', () => {
  const now = new Date(2026, 11, 31);
  assert.equal(isUnder(16, '2010-12-31', now), false);
  assert.equal(isUnder(16, '2011-01-01', now), true);
  assert.equal(isUnder(16, '', now), false);
});

t('ziua de naștere', () => {
  assert.equal(isBirthday('1995-01-04', new Date(2027, 0, 4, 23)), true);
  assert.equal(isBirthday('1995-01-04', new Date(2027, 0, 5)), false);
  assert.equal(isBirthday('2000-02-29', new Date(2027, 1, 28)), true);
  assert.equal(isBirthday('2000-02-29', new Date(2028, 1, 28)), false);
  assert.equal(isBirthday(null), false);
});

let ok = 0;
for (const [name, fn] of tests) { try { fn(); ok++; } catch (e) { console.log('FAIL', name, e.message); } }
console.log(`${ok}/${tests.length} teste trecute`);
if (ok < tests.length) process.exit(1);
