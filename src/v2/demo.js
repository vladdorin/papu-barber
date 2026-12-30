// Date de test pentru varianta v2 în modul DEMO (EXPO_PUBLIC_DEMO=1).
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
  birth_date: '1995-06-12',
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
    return { id: `my-${i}`, starts_at: iso(start), ends_at: iso(plus(start, s.duration_min)), status, services: s };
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
  return out;
}

export const demoWait = (ms = 450) => new Promise((r) => setTimeout(r, ms));

// setarea „programări în avans”, ținută doar în memorie în modul demo
let demoHorizon = null;
export const demoBookingHorizon = () => Promise.resolve(demoHorizon);
export function setDemoBookingHorizon(h) {
  demoHorizon = h && (h.weeks || h.until) ? h : null;
}
