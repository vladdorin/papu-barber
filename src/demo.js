// Modul DEMO, doar pentru teste locale (EXPO_PUBLIC_DEMO=1; build-ul de producție nu-l setează).
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

// Scopul: să se vadă toate ecranele (cont, admin, liste) fără login real și fără să scrie nimic în baza de date.
// Serviciile, programul și orele libere rămân cele reale (citire publică).

const listeners = new Set();
let loggedIn = true; // pornim conectați ca admin, ca să se vadă toate tab-urile

export const demoUser = { id: 'demo-user', email: 'andrei@exemplu.ro' };
export const demoSession = { user: demoUser, access_token: 'demo' };

export const demoAuth = {
  session: () => (loggedIn ? demoSession : null),
  signIn() {
    loggedIn = true;
    listeners.forEach((fn) => fn('SIGNED_IN', demoSession));
  },
  signOut() {
    loggedIn = false;
    listeners.forEach((fn) => fn('SIGNED_OUT', null));
  },
  onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export const demoProfile = {
  id: demoUser.id,
  first_name: 'Andrei',
  last_name: 'Popescu',
  phone: '+40745123456',
  // EXPO_PUBLIC_DEMO_BIRTHDAY=1: azi e ziua lui, ca să se vadă urarea
  birth_date: process.env.EXPO_PUBLIC_DEMO_BIRTHDAY === '1' ? `1995-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}` : '1995-06-12',
  marketing_consent: true,
};

const SVC = {
  tuns: { name: 'Tuns', price_ron: 65, duration_min: 45 },
  barba: { name: 'Aranjat Barbă', price_ron: 30, duration_min: 15 },
  combo: { name: 'Tuns + barbă', price_ron: 80, duration_min: 60 },
};

// ora h:m în ziua de azi + n zile
function at(n, h, m = 0) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); // în weekend e închis
  d.setHours(h, m, 0, 0);
  return d;
}
const iso = (d) => d.toISOString();
const plus = (d, min) => new Date(d.getTime() + min * 60000);

export function demoMyBookings() {
  const rows = [
    [3, 11, 0, SVC.combo, 'confirmed'],
    [-12, 17, 30, SVC.tuns, 'confirmed'],
    [-33, 10, 15, SVC.barba, 'confirmed'],
    [-41, 16, 0, SVC.tuns, 'cancelled'],
    [-60, 12, 0, SVC.combo, 'confirmed'],
  ];
  return rows.map(([n, h, m, s, status], i) => {
    const start = at(n, h, m);
    const child = i === 2; // una făcută pentru copil
    return { id: `my-${i}`, starts_at: iso(start), ends_at: iso(plus(start, s.duration_min)), status, services: s, for_other: child, client_name: child ? 'Luca Popescu' : 'Andrei Popescu', client_phone: '+40745123456', ...(i === 0 ? { price_ron: 64, promo_label: '20% reducere' } : {}) };
  });
}

export function demoMyWaitlist() {
  const d = at(6, 0);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return [{ id: 'wait-1', day, freed_at: null, services: { name: 'Tuns' } }];
}

// Programările din agenda lui Papu, pentru intervalul cerut de ecranul de admin
const NAMES = ['Mihai Ionescu', 'Radu Pop', 'Alex Muntean', 'Vlad Dumitru', 'Cristi Oprea', 'Darius Moldovan', 'Sergiu Rusu', 'Ionuț Stan', 'Bogdan Lazăr', 'Tudor Matei'];
export function demoAdminBookings(fromISO, toISO) {
  const from = new Date(fromISO);
  const to = new Date(toISO);
  const out = [];
  let k = 0;
  for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d < to; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0) continue; // duminica e închis
    const slots = d.getDay() === 6 ? [10, 11.25, 13] : [10, 11, 12.5, 14, 15.75, 17.25];
    slots.forEach((t, j) => {
      if ((d.getDate() + j) % 3 === 0) return; // câteva goluri, să arate natural
      const s = [SVC.tuns, SVC.combo, SVC.barba][(d.getDate() + j) % 3];
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(t), Math.round((t % 1) * 60));
      if (start < from || start >= to) return;
      const name = NAMES[k++ % NAMES.length];
      out.push({
        id: `adm-${start.getTime()}`,
        starts_at: iso(start),
        ends_at: iso(plus(start, s.duration_min)),
        client_name: name,
        client_phone: `+4074${String(1000000 + ((k * 7919) % 8999999)).slice(0, 7)}`,
        status: k % 11 === 0 ? 'cancelled' : 'confirmed',
        services: { name: s.name, price_ron: s.price_ron },
      });
    });
  }
  const mine = added.filter((b) => new Date(b.starts_at) >= from && new Date(b.starts_at) < to);
  return [...out, ...mine]
    .map((b) => (ends[b.id] ? { ...b, ends_at: ends[b.id] } : b))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

// Schimbările făcute în demo (programări adăugate, durate, cereri), ținute doar în memorie
const added = [];
const ends = {};
let seq = 0;
const row = ({ startsAt, endsAt, clientName, clientPhone }, status) => ({
  id: `demo-${++seq}`, starts_at: startsAt, ends_at: endsAt, client_name: clientName, client_phone: clientPhone || '', status, services: { name: 'Tuns', price_ron: 65 },
});
export async function demoAddBooking(b) {
  await demoWait();
  const r = row(b, 'confirmed');
  added.push(r);
  return { id: r.id };
}
let pending = [
  { ...row({ startsAt: iso(at(2, 12)), endsAt: iso(at(2, 12, 45)), clientName: 'Radu Pop', clientPhone: '+40745000111' }, 'pending'), approval_reason: 'day' },
  { ...row({ startsAt: iso(at(4, 16)), endsAt: iso(at(4, 16, 45)), clientName: 'Alex Muntean', clientPhone: '+40745000222' }, 'pending'), approval_reason: 'week' },
];
export const demoPendingBookings = () => Promise.resolve(pending);
export async function demoAnswer(id, ok) {
  await demoWait();
  const p = pending.find((x) => x.id === id);
  pending = pending.filter((x) => x !== p);
  if (ok && p) added.push({ ...p, status: 'confirmed' });
}
export async function demoSetEnd(id, endsAt) {
  await demoWait();
  ends[id] = endsAt;
}
// a 3-a programare făcută în demo pe aceeași zi primește răspunsul „așteaptă aprobarea”
const demoDays = {};
export async function demoCreateBooking(b) {
  await demoWait(700);
  const day = b.startsAt.slice(0, 10);
  demoDays[day] = (demoDays[day] || 0) + 1;
  return demoDays[day] > 2 ? { id: 'demo-booking', status: 'pending', reason: 'day' } : { id: 'demo-booking', status: 'confirmed' };
}
export const demoClients = () => ({
  profiles: [{ id: 'p1', first_name: 'Ionuț', last_name: 'Stan', phone: '+40745333444' }],
  bookings: NAMES.map((n, i) => ({ client_name: n, client_phone: i % 4 === 3 ? '' : `+4074500${1000 + i * 37}`, service_id: null, starts_at: '' })),
});

export const demoWait = (ms = 450) => new Promise((r) => setTimeout(r, ms));

// setarea „programări în avans”, ținută doar în memorie în modul demo
let demoHorizon = { weeks: 2, until: null };
export const demoBookingHorizon = () => Promise.resolve(demoHorizon);
export function setDemoBookingHorizon(h) {
  demoHorizon = h && (h.weeks || h.until) ? h : null;
}

// Promoții și porecle raportate, ținute doar în memorie
const key = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let promos = [
  { id: 'pr1', audience: 'all', kind: 'percent', value: 20, from_day: key(0), to_day: key(10), weekdays: null, service_ids: null, bday_before: 0, bday_after: 0, notify_before: 7, once: false, active: true, message: 'La Papu ai 20% reducere. Programează-te din aplicație.', used: 3 },
  { id: 'pr2', audience: 'birthday', kind: 'gift', gift: 'aranjat barba', from_day: key(-30), to_day: null, service_ids: null, bday_before: 3, bday_after: 3, notify_before: 7, once: false, active: true, message: 'La Papu primești gratis: aranjat barba de ziua ta. Programează-te din aplicație.', used: 1 },
];
export const demoPromotions = () => Promise.resolve([...promos]);
export const demoMyPromos = () => Promise.resolve(promos.filter((p) => p.active && (p.audience === 'all' || (p.audience === 'birthday' && process.env.EXPO_PUBLIC_DEMO_BIRTHDAY === '1'))).map((p) => (p.audience === 'birthday' ? { ...p, from_day: key(-3), to_day: key(3) } : p)));
export async function demoSavePromotion(p) {
  await demoWait();
  const saved = { used: 0, ...promos.find((x) => x.id === p.id), ...p, id: p.id || `pr-${Date.now()}` };
  promos = [saved, ...promos.filter((x) => x.id !== saved.id)];
  return saved;
}
export async function demoDeletePromotion(id) {
  await demoWait();
  promos = promos.filter((p) => p.id !== id);
}
let reported = [{ user_id: 'u1', nickname: 'Porecla_Urata', reports: 2 }];
export const demoReported = () => Promise.resolve(reported);
export async function demoModerate(r) {
  await demoWait();
  reported = reported.filter((x) => x !== r);
}
export const demoBoard = () => ['Foarfeca9', 'BarbosuAlba', 'Mihai_T', 'Andrei95', 'Porecla_Urata'].map((nickname, i) => ({ rnk: i + 1, nickname, score: 120 - i * 17, is_me: nickname === 'Andrei95' }));
