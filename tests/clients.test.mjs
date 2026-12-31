// Teste pentru căutarea clienților. Rulare: node tests/clients.test.mjs
import assert from 'node:assert/strict';
import { buildDirectory, searchClients } from '../src/clients.js';

const list = buildDirectory({
  profiles: [{ id: 'a1', first_name: 'Ionuț', last_name: 'Stan', phone: '+40745333444' }, { id: 'papu', first_name: 'Papu', last_name: '', phone: '+40745210590' }],
  bookings: [
    { client_name: 'Radu Pop', client_phone: '', service_id: 's2' },
    { client_name: 'radu pop', client_phone: '+40745000111', service_id: 's1' },
    { client_name: 'Radu Pop', client_phone: '+40722999888', service_id: 's1' },
    { client_name: 'Ionut Stan', client_phone: '0745 333 444', service_id: 's1' },
  ],
});
const names = (q) => searchClients(list, q).map((c) => c.name);
const tests = [
  ['găsește fără diacritice, cu cuvintele în orice ordine', () => { assert.deepEqual(names('ionut'), ['Ionut Stan']); assert.deepEqual(names('stan io'), ['Ionut Stan']); }],
  ['contul se leagă după telefon', () => { assert.equal(searchClients(list, 'ionut')[0].clientId, 'a1'); assert.equal(searchClients(list, 'radu')[0].clientId, null); }],
  ['același om cu și fără telefon apare o dată; alt telefon = alt om', () => { const r = searchClients(list, 'radu'); assert.equal(r.length, 2); assert.equal(r[0].phone, '+40745000111'); assert.equal(r[0].serviceId, 's2'); }],
  ['caută și după telefon', () => { assert.deepEqual(names('0745 333'), ['Ionut Stan']); }],
  ['fără text, fără rezultate', () => { assert.deepEqual(names('  '), []); }],
];
let failed = 0;
for (const [name, fn] of tests) { try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, e.message); } }
if (failed) process.exit(1);
