// Promoții: textele și potrivirea unei promoții cu o programare. Fără dependențe, ușor de testat.
// Regulile adevărate sunt pe server (migration-19); aici doar arătăm dinainte același rezultat.
const MON = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const num = (v) => String(Number(v)).replace('.', ',');

export function rewardText(p) {
  if (p.kind === 'percent') return `${num(p.value)}% reducere`;
  if (p.kind === 'amount') return `${num(p.value)} lei reducere`;
  return `Gratis: ${(p.gift || '').trim()}`;
}
export function rewardTag(p) {
  if (p.kind === 'percent') return `−${num(p.value)}%`;
  if (p.kind === 'amount') return `−${num(p.value)} lei`;
  return 'Cadou';
}

// „4–10 ianuarie”, „29 decembrie – 3 ianuarie”, „pe 4 ianuarie”, „de pe 4 ianuarie”
export function periodText(from, to) {
  const a = parse(from);
  if (!to) return from <= keyOf(new Date()) ? 'fără dată limită' : `de pe ${a.getDate()} ${MON[a.getMonth()]}`;
  const b = parse(to);
  if (from === to) return `pe ${a.getDate()} ${MON[a.getMonth()]}`;
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${a.getDate()}–${b.getDate()} ${MON[a.getMonth()]}`;
  return `${a.getDate()} ${MON[a.getMonth()]} – ${b.getDate()} ${MON[b.getMonth()]}`;
}

const WD = ['duminica', 'lunea', 'marțea', 'miercurea', 'joia', 'vinerea', 'sâmbăta'];
// Condițiile în plus: „marțea și joia, între 10:00 și 14:00”
export function limitsText(p) {
  const out = [];
  if (p.weekdays?.length) {
    const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => p.weekdays.includes(d)).map((d) => WD[d]);
    out.push(days.length > 1 ? `${days.slice(0, -1).join(', ')} și ${days.at(-1)}` : days[0]);
  }
  const a = p.hour_from?.slice(0, 5);
  const b = p.hour_to?.slice(0, 5);
  if (a && b) out.push(`între ${a} și ${b}`);
  else if (a) out.push(`de la ${a}`);
  else if (b) out.push(`până la ${b}`);
  return out.join(', ');
}

export function servicesText(p, services) {
  if (!p.service_ids?.length) return '';
  return services.filter((s) => p.service_ids.includes(s.id)).map((s) => s.name).join(', ');
}

export function birthdayText(p) {
  if (!p.bday_before && !p.bday_after) return 'în ziua lui de naștere';
  return p.bday_before === p.bday_after ? `cu ${p.bday_before} zile înainte și după ziua lui` : `de la ${p.bday_before} zile înainte la ${p.bday_after} zile după ziua lui`;
}

// Mesajul propus pentru notificare; Papu îl poate schimba
export function autoMessage(p, services = []) {
  const at = servicesText(p, services);
  const gift = p.kind === 'gift';
  const what = gift ? `primești gratis: ${(p.gift || '').trim() || '…'}` : `ai ${rewardText(p)}`;
  const where = at ? ` la ${at}` : '';
  const limits = limitsText(p);
  let when;
  if (p.audience === 'birthday') when = !p.bday_before && !p.bday_after ? ' în ziua ta de naștere' : ' de ziua ta';
  else if (p.audience === 'new') when = ' la prima programare';
  else when = p.to_day ? `, ${periodText(p.from_day, p.to_day)}` : '';
  const full = `La Papu ${what}${where}${when}${limits ? `, ${limits}` : ''}. Programează-te din aplicație.`;
  return full.length <= 180 ? full : `La Papu ${what}${when}. Vezi detaliile în aplicație.`.slice(0, 180);
}

// Intervalele rapide. Weekendul: sâmbăta și duminica cele mai apropiate, inclusiv azi.
export function quickRange(key, now = new Date()) {
  const d = (n) => keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  const wd = now.getDay();
  if (key === 'today') return { from_day: d(0), to_day: d(0) };
  if (key === 'weekend') return wd === 0 ? { from_day: d(0), to_day: d(0) } : { from_day: d(6 - wd), to_day: d(7 - wd) };
  if (key === 'week') return { from_day: d(0), to_day: d(6) };
  if (key === 'month') return { from_day: d(0), to_day: keyOf(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  return { from_day: d(0), to_day: null };
}

export function promoState(p, now = new Date()) {
  const today = keyOf(now);
  if (p.to_day && p.to_day < today) return 'ended';
  if (!p.active) return 'stopped';
  return p.from_day > today ? 'planned' : 'on';
}

export const coversService = (p, serviceId) => !p.service_ids?.length || p.service_ids.includes(serviceId);
// pentru altcineva se aplică doar promoțiile deschise tuturor
export const isOpenToAll = (p) => p.audience === 'all' && !p.once;

export function matches(p, serviceId, start) {
  const day = keyOf(start);
  const time = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
  return coversService(p, serviceId)
    && day >= p.from_day && (!p.to_day || day <= p.to_day)
    && (!p.weekdays?.length || p.weekdays.includes(start.getDay()))
    && (!p.hour_from || time >= p.hour_from.slice(0, 5))
    && (!p.hour_to || time < p.hour_to.slice(0, 5));
}

// Prețul unei programări: cea mai mare reducere (nu se adună), plus cadourile. null = nicio promoție.
export function dealFor(promos, service, start) {
  if (!service || !start) return null;
  const base = Number(service.price_ron);
  const ok = promos.filter((p) => matches(p, service.id, start));
  let best = null;
  for (const p of ok) {
    if (p.kind === 'gift') continue;
    const cut = p.kind === 'percent' ? (base * (100 - Number(p.value))) / 100 : base - Number(p.value);
    const price = Math.max(0, Math.round(cut));
    if (price < base && (!best || price < best.price)) best = { price, label: rewardText(p) };
  }
  const gifts = ok.filter((p) => p.kind === 'gift').map(rewardText);
  if (!best && !gifts.length) return null;
  return { base, price: best ? best.price : base, label: [best?.label, ...gifts].filter(Boolean).join(' + ') };
}
