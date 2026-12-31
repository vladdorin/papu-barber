// Logica pură de disponibilitate. Fără dependențe, ușor de testat.

const STEP_MIN = 15;

// date: 'YYYY-MM-DD'; 'HH:MM' pentru ore; ora locală a dispozitivului (Europe/Bucharest pentru Papu)
function atTime(dateStr, hhmm) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, min] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h, min, 0, 0);
}

export function dayString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Returnează sloturile de start (Date) pentru o zi și un serviciu.
// dayHours: excepții pe date planificate de admin (au prioritate față de programul săptămânal)
// Mod „smart”: un start e acceptat doar dacă golul rămas în față și în spate e 0 sau cel puțin
// minServiceMin (cel mai scurt serviciu). Astfel nu rămân fragmente de timp mort prea mici să încapă ceva.
function fitsSmart(start, end, open, close, bookedRanges, minMs) {
  let prevEnd = open.getTime();
  let nextStart = close.getTime();
  for (const r of bookedRanges) {
    const rs = new Date(r.starts_at).getTime();
    const re = new Date(r.ends_at).getTime();
    if (re <= start.getTime()) prevEnd = Math.max(prevEnd, re);
    if (rs >= end.getTime()) nextStart = Math.min(nextStart, rs);
  }
  const before = start.getTime() - prevEnd;
  const after = nextStart - end.getTime();
  // lipit de programarea dinainte: cea mai bună așezare posibilă, chiar dacă rămân câteva minute după (la fel pe server)
  const flush = bookedRanges.some((r) => !r.external && new Date(r.ends_at).getTime() === start.getTime());
  return flush || ((before === 0 || before >= minMs) && (after === 0 || after >= minMs));
}

export function buildSlots({ dateStr, durationMin, weeklyHours, dayHours = [], blockedDays, bookedRanges, now = new Date(), smart = false, minServiceMin = 15 }) {
  if (blockedDays.has(dateStr)) return [];

  const override = dayHours.find((d) => d.day === dateStr);
  const weekday = atTime(dateStr, '00:00').getDay();
  const hours = override ?? weeklyHours.find((h) => h.weekday === weekday);
  if (!hours || hours.closed || !hours.open_time || !hours.close_time) return [];

  const open = atTime(dateStr, hours.open_time.slice(0, 5));
  const close = atTime(dateStr, hours.close_time.slice(0, 5));
  const durationMs = durationMin * 60 * 1000;
  const slots = [];

  // Începuturi posibile: din 15 în 15 minute, plus exact la sfârșitul unei programări
  // (ex. Papu a scurtat o tunsoare la 20 de minute: următorul poate veni la 10:20, nu abia la 10:30)
  const starts = new Set();
  for (let t = open.getTime(); t + durationMs <= close.getTime(); t += STEP_MIN * 60 * 1000) starts.add(t);
  for (const r of bookedRanges) {
    const t = new Date(r.ends_at).getTime();
    if (!r.external && t >= open.getTime() && t + durationMs <= close.getTime()) starts.add(t);
  }

  for (const t of [...starts].sort((a, b) => a - b)) {
    const start = new Date(t);
    const end = new Date(t + durationMs);

    if (start <= now) continue; // nu poți rezerva în trecut

    const overlaps = bookedRanges.some((r) => {
      const rs = new Date(r.starts_at).getTime();
      const re = new Date(r.ends_at).getTime();
      return start.getTime() < re && end.getTime() > rs;
    });
    if (overlaps) continue;
    if (smart && !fitsSmart(start, end, open, close, bookedRanges, minServiceMin * 60 * 1000)) continue;

    slots.push(start);
  }
  return slots;
}

// Ora începe exact la sfârșitul unei programări existente (interval lipit, recomandat în modul smart)
export function isAdjacentStart(start, bookedRanges) {
  const t = start.getTime();
  return bookedRanges.some((r) => new Date(r.ends_at).getTime() === t);
}

export function formatTime(date) {
  return date.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
}

export function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

// Până când se pot face programări (setarea lui Papu din Admin → Program → „Programări în avans”).
// horizon = { weeks, until } (sau direct un număr de săptămâni):
//   until 'YYYY-MM-DD' = până la data aleasă, inclusiv. După ce data trece, revine limita standard.
//   weeks = săptămâni în avans, cu azi inclus: 2 săptămâni = azi + 13 zile.
// Fără nicio limită: null.
export const DEFAULT_WEEKS = 2;
export function lastBookableDay(horizon, from = new Date()) {
  const h = typeof horizon === 'number' ? { weeks: horizon } : horizon || {};
  if (h.until && h.until >= dayString(from)) {
    const [y, m, d] = h.until.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const weeks = h.until ? DEFAULT_WEEKS : h.weeks;
  if (weeks > 0) return addDays(from, weeks * 7 - 1);
  return null;
}
export function beyondHorizon(dateStr, horizon, from = new Date()) {
  const last = lastBookableDay(horizon, from);
  return !!last && dateStr > dayString(last);
}
// Câte luni după cea curentă arată calendarul: până la ultima zi programabilă, altfel `fallback`
export function monthsUntil(last, fallback = 2, from = new Date()) {
  if (!last) return fallback;
  return Math.max(0, last.getFullYear() * 12 + last.getMonth() - (from.getFullYear() * 12 + from.getMonth()));
}

// Luni a săptămânii care conține data dată
export function mondayOf(date) {
  return addDays(date, -((date.getDay() + 6) % 7));
}

export function nextDays(count = 14, from = new Date()) {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    return d;
  });
}
