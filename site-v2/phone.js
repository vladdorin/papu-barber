// Validarea numărului de telefon. Acceptă:
//  - România: 07xx xxx xxx (mobil), 02x/03x xxx xxx (fix), cu 0, +40 sau 0040
//  - Internațional: +cod-țară și numărul, de exemplu +44 7700 900123
// Returnează numărul normalizat (+40…, +44…), ca să fie același în baza de date și în tel: links.
export const PHONE_ERROR = 'Număr invalid. Ex: 0745 210 590 sau +44 7700 900123.';

export function normalizePhone(input) {
  let s = String(input || '').replace(/[\s\-().\/]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);

  let out = null;
  if (/^0[237]\d{8}$/.test(s)) {
    out = '+40' + s.slice(1); // număr românesc cu 0
  } else if (/^\+40[237]\d{8}$/.test(s)) {
    out = s; // românesc, cu prefix
  } else if (/^\+[1-9]\d{6,14}$/.test(s) && !s.startsWith('+40')) {
    out = s; // internațional (E.164: cel mult 15 cifre)
  }
  return out ? { ok: true, value: out } : { ok: false, error: PHONE_ERROR };
}
