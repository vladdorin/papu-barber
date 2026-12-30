// Teste pentru data nașterii. Rulare: node tests/dates.test.mjs
import assert from 'node:assert/strict';
import { formatBirthDate, parseBirthDate } from '../src/dates.js';

const now = new Date(2026, 11, 28);
const tests = [];
const t = (name, fn) => tests.push([name, fn]);

t('gol = fără dată (opțională)', () => assert.deepEqual(parseBirthDate('  ', now), { ok: true, value: null }));
t('ZZ.LL.AAAA', () => assert.equal(parseBirthDate('21.03.1995', now).value, '1995-03-21'));
t('Z/L/AAAA', () => assert.equal(parseBirthDate('1/2/2000', now).value, '2000-02-01'));
t('AAAA-LL-ZZ', () => assert.equal(parseBirthDate('1995-03-21', now).value, '1995-03-21'));
t('dată inexistentă', () => assert.equal(parseBirthDate('31.02.1995', now).ok, false));
t('în viitor', () => assert.equal(parseBirthDate('01.01.2030', now).ok, false));
t('format greșit', () => assert.equal(parseBirthDate('martie 1995', now).ok, false));
t('afișare', () => assert.equal(formatBirthDate('1995-03-21'), '21.03.1995'));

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
