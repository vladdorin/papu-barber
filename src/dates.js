// Data nașterii: acceptă ZZ.LL.AAAA (și cu / sau -) sau AAAA-LL-ZZ.
// Returnează { ok: true, value: 'AAAA-LL-ZZ' | null } sau { ok: false, error }.
const pad = (n) => String(n).padStart(2, '0');

export function parseBirthDate(input, now = new Date()) {
  const v = String(input || '').trim();
  if (!v) return { ok: true, value: null }; // opțională
  let y;
  let mo;
  let d;
  let m = v.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (m) {
    d = Number(m[1]);
    mo = Number(m[2]);
    y = Number(m[3]);
  } else if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    y = Number(m[1]);
    mo = Number(m[2]);
    d = Number(m[3]);
  } else {
    return { ok: false, error: 'Scrie data ca ZZ.LL.AAAA, de exemplu 21.03.1995.' };
  }
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
    return { ok: false, error: 'Data nu există în calendar.' };
  }
  if (y < 1900 || dt > now) return { ok: false, error: 'Data nașterii nu este validă.' };
  return { ok: true, value: `${y}-${pad(mo)}-${pad(d)}` };
}

// 'AAAA-LL-ZZ' -> 'ZZ.LL.AAAA' (pentru afișare)
export function formatBirthDate(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

// Sub 14 ani cerem acordul unui părinte, iar ofertele se trimit de la 16. Fără dată completată nu știm, deci nu blocăm.
export function isUnder(age, iso, now = new Date()) {
  if (!iso) return false;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y + age, m - 1, d) > now;
}

// E azi ziua lui? 29 februarie se sărbătorește pe 28 în anii obișnuiți, ca pe server.
export function isBirthday(iso, now = new Date()) {
  if (!iso) return false;
  const [, m, d] = iso.split('-').map(Number);
  const y = now.getFullYear();
  const day = m === 2 && d === 29 && new Date(y, 1, 29).getMonth() !== 1 ? 28 : d;
  return now.getMonth() === m - 1 && now.getDate() === day;
}
