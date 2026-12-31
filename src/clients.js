// Lista de clienți pentru căutarea din „Adaugă programare”. Fără dependențe, ușor de testat.

// fără majuscule și diacritice: „Ionuț” se găsește și scriind „ionut”
export const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const digits = (s) => String(s || '').replace(/\D/g, '');
const phoneKey = (s) => digits(s).slice(-9);

// profiles: conturile; bookings: programările, de la cea mai nouă la cea mai veche.
// Întoarce [{ name, phone, clientId, serviceId, visits }], cei mai recenți primii.
export function buildDirectory({ profiles, bookings }) {
  const accounts = profiles.map((p) => ({ id: p.id, name: `${p.first_name || ''} ${p.last_name || ''}`.trim(), phone: p.phone || '' }));
  // Contul se leagă doar după telefon: client_id din programare poate fi al lui Papu, dacă a programat el pe altcineva
  const accountByPhone = new Map();
  for (const a of accounts) if (phoneKey(a.phone)) accountByPhone.set(phoneKey(a.phone), a.id);

  const out = [];
  const find = (name, phone) => out.find((c) => fold(c.name) === fold(name) && (!phone || !c.phone || phoneKey(c.phone) === phoneKey(phone)));
  for (const b of bookings) {
    if (!fold(b.client_name)) continue;
    let c = find(b.client_name, b.client_phone);
    if (!c) {
      c = { name: b.client_name.trim(), phone: '', clientId: null, serviceId: b.service_id ?? null, visits: 0 };
      out.push(c);
    }
    if (!c.phone && b.client_phone) c.phone = b.client_phone;
    c.visits += 1;
  }
  for (const a of accounts) {
    if (!fold(a.name)) continue;
    const c = find(a.name, a.phone);
    if (!c) out.push({ name: a.name, phone: a.phone, clientId: a.id, serviceId: null, visits: 0 });
    else if (!c.phone) c.phone = a.phone;
  }
  for (const c of out) if (!c.clientId && c.phone) c.clientId = accountByPhone.get(phoneKey(c.phone)) ?? null;
  return out;
}

// Caută după orice bucată din nume (în orice ordine) sau din telefon
export function searchClients(list, query, limit = 5) {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const num = digits(query).replace(/^0/, '');
  const byPhone = num.length >= 3 && !/[a-z]/.test(fold(query));
  const hits = list.filter((c) => (byPhone ? digits(c.phone).includes(num) : words.every((w) => fold(c.name).includes(w))));
  // întâi cei la care un cuvânt din nume începe cu ce s-a scris
  const starts = (c) => fold(c.name).split(' ').some((n) => n.startsWith(words[0]));
  return [...hits.filter(starts), ...hits.filter((c) => !starts(c))].slice(0, limit);
}
