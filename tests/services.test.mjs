// Teste pentru ordinea serviciilor. Rulare: node tests/services.test.mjs
import assert from 'node:assert/strict';
import { byPopularity } from '../src/services.js';

const names = (l) => byPopularity(l).map((s) => s.name);
const S = (name, price_ron) => ({ name, price_ron });
assert.deepEqual(names([S('Aranjat Barbă', 30), S('Tuns', 65), S('Tuns + barbă', 80)]), ['Tuns', 'Tuns + barbă', 'Aranjat Barbă']);
assert.deepEqual(names([S('Vopsit', 90), S('Ceară', 20), S('Barba', 30), S('TUNS', 65)]), ['TUNS', 'Barba', 'Ceară', 'Vopsit']);
console.log('2/2 teste trecute');
