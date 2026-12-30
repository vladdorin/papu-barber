// Papu the Barber · varianta v2 (site static, fără build)
// Datele vin live din același Supabase ca aplicația: servicii, program, zile blocate, ore ocupate.
// Logica orelor libere e aceeași ca în aplicație (slots.js e copiat din src/slots.js).
import { buildSlots, dayString, formatTime, isAdjacentStart, addDays } from './slots.js';
import { normalizePhone } from './phone.js';

const CFG = {
  url: 'https://shvtlfptynnkgofxoayf.supabase.co',
  key: 'sb_publishable_Otb2yspCRIgK-5_BO9HZaQ_QwYAxZvF',
  // false = programarea NU se trimite (versiune de test, ca să nu apară programări false în agenda lui Papu).
  // true = creează programarea reală, exact ca aplicația.
  liveBooking: false,
  days: 21,
  address: 'Strada Tulnicului nr. 16, Alba Iulia',
};

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- Supabase (REST, fără SDK)
async function rest(path) {
  const r = await fetch(`${CFG.url}/rest/v1/${path}`, { headers: { apikey: CFG.key } });
  if (!r.ok) throw new Error(`Supabase ${r.status}`);
  return r.json();
}
async function rpc(name, body) {
  const r = await fetch(`${CFG.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: CFG.key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const err = new Error(data?.message || `Supabase ${r.status}`);
    err.code = data?.code;
    throw err;
  }
  return data;
}
async function calendarFn(body) {
  const r = await fetch(`${CFG.url}/functions/v1/calendar-sync`, {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: `Bearer ${CFG.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`calendar ${r.status}`);
  return r.json();
}

// ---------------------------------------------------------------- Texte și date
const WD_SHORT = ['Du', 'Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ'];
const WD_FULL = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
const WD_LIST = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const MON_SHORT = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const hm = (t) => (t ? t.slice(0, 5) : '');
const shortH = (t) => { const [h, m] = hm(t).split(':'); return m === '00' ? String(+h) : `${+h}:${m}`; };
const today0 = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };

function relDay(d) {
  const diff = Math.round((d - today0()) / 864e5);
  if (diff === 0) return 'azi';
  if (diff === 1) return 'mâine';
  if (diff < 7) return WD_FULL[d.getDay()];
  return `${d.getDate()} ${MON_SHORT[d.getMonth()]}`;
}
const longDate = (d) => `${cap(WD_FULL[d.getDay()])}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;

// Text scurt pentru servicii (baza de date are doar nume, durată, preț)
const SVC_INFO = {
  tuns: { desc: 'Fade sau clasic, cum îți stă bine.', img: 'img/tuns.jpg' },
  'aranjat barbă': { desc: 'Contur cu brici, formă curată și finisaj.', img: 'img/barba.jpg' },
  barbă: { desc: 'Contur cu brici, formă curată și finisaj.', img: 'img/barba.jpg' },
  'tuns + barbă': { desc: 'Pachetul complet, într-o singură vizită.', img: 'img/tuns-barba.jpg' },
};
const FALLBACK_IMG = ['img/fade2.jpg', 'img/razor.jpg', 'img/clippers.jpg', 'img/beard.jpg'];
const svcInfo = (s, i) => SVC_INFO[(s.name || '').trim().toLowerCase()] || { desc: '', img: FALLBACK_IMG[i % FALLBACK_IMG.length] };
const price = (s) => `${Number(s.price_ron).toLocaleString('ro-RO', { maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------- Starea
const S = {
  services: [],
  weekly: [],
  dayHours: [],
  blocked: new Set(),
  smart: false,
  minServiceMin: 15,
  booked: new Map(), // 'YYYY-MM-DD' -> Promise<ranges>
  serviceId: null,
  day: null,
  slot: null,
  lastBooking: null,
};
const service = () => S.services.find((s) => s.id === S.serviceId);

function hoursFor(dateStr) {
  if (S.blocked.has(dateStr)) return null;
  const override = S.dayHours.find((d) => d.day === dateStr);
  const wd = new Date(dateStr + 'T00:00:00').getDay();
  const h = override ?? S.weekly.find((x) => x.weekday === wd);
  if (!h || h.closed || !h.open_time || !h.close_time) return null;
  return h;
}

function bookedFor(date) {
  const key = dayString(date);
  if (!S.booked.has(key)) {
    const from = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const to = new Date(from.getTime() + 864e5);
    const p = Promise.all([
      rpc('booked_ranges', { from_ts: from.toISOString(), to_ts: to.toISOString() }),
      // Dacă Google Calendar nu răspunde, rămân doar programările din aplicație (ca în aplicație)
      calendarFn({ action: 'busy', from: from.toISOString(), to: to.toISOString() })
        .then((r) => (r.busy || []).map((b) => ({ starts_at: b.start, ends_at: b.end })))
        .catch(() => []),
    ]).then(([a, b]) => [...(a || []), ...b]);
    p.catch(() => S.booked.delete(key));
    S.booked.set(key, p);
  }
  return S.booked.get(key);
}

function slotsFor(date, svc, booked) {
  return buildSlots({
    dateStr: dayString(date),
    durationMin: svc.duration_min,
    weeklyHours: S.weekly,
    dayHours: S.dayHours,
    blockedDays: S.blocked,
    bookedRanges: booked,
    smart: S.smart,
    minServiceMin: S.minServiceMin,
  });
}

// ---------------------------------------------------------------- Încărcare
async function load() {
  const from = dayString(today0());
  const to = dayString(addDays(today0(), CFG.days + 7));
  const [services, weekly, dayHours, blocked, smart] = await Promise.all([
    rest('services?select=*&active=eq.true&order=price_ron'),
    rest('weekly_hours?select=*'),
    rest(`day_hours?select=day,open_time,close_time,closed&day=gte.${from}&day=lte.${to}`).catch(() => []),
    rest('blocked_dates?select=day').catch(() => []),
    rest('app_settings?select=value&key=eq.smart_scheduling').catch(() => []),
  ]);
  S.services = services;
  S.weekly = weekly;
  S.dayHours = dayHours;
  S.blocked = new Set(blocked.map((b) => b.day));
  let v = smart?.[0]?.value;
  if (typeof v === 'string') try { v = JSON.parse(v); } catch { v = null; }
  S.smart = !!v?.enabled;
  S.minServiceMin = services.length ? Math.min(...services.map((s) => s.duration_min)) : 15;
  const tuns = services.find((s) => s.name.trim().toLowerCase() === 'tuns');
  S.serviceId = (tuns || services[0])?.id ?? null;
}

// ---------------------------------------------------------------- Servicii
function renderServices() {
  const box = $('#services');
  if (!S.services.length) {
    box.innerHTML = '<p class="muted">Serviciile nu sunt disponibile momentan.</p>';
    return;
  }
  box.innerHTML = S.services
    .map((s, i) => {
      const info = svcInfo(s, i);
      return `<article class="glass svc spot" data-reveal style="--d:${i + 1}">
        <div class="svc-photo"><img src="${info.img}" alt="" loading="lazy"><span class="svc-dur">${s.duration_min} min</span></div>
        <div class="svc-body">
          <h3 class="svc-name">${esc(s.name)}</h3>
          ${info.desc ? `<p class="svc-desc">${esc(info.desc)}</p>` : ''}
          <div class="svc-foot">
            <div class="svc-price">${price(s)}<small>lei</small></div>
            <button class="btn btn-ink btn-sm" data-pick="${s.id}">Alege</button>
          </div>
        </div>
      </article>`;
    })
    .join('');
  observeReveals(box);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    pickService(b.dataset.pick);
    $('#programare').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  });
}

// ---------------------------------------------------------------- Programare
function renderSeg() {
  const seg = $('#svcSeg');
  seg.innerHTML =
    '<span class="seg-pill" id="segPill"></span>' +
    S.services
      .map((s) => `<button type="button" role="radio" aria-checked="${s.id === S.serviceId}" data-id="${s.id}">${esc(s.name)}<small>${price(s)} lei</small></button>`)
      .join('');
  seg.onclick = (e) => {
    const b = e.target.closest('button[data-id]');
    if (b) pickService(b.dataset.id);
  };
  requestAnimationFrame(moveSegPill);
}
function moveSegPill() {
  const pill = $('#segPill');
  const b = $('#svcSeg button[aria-checked="true"]');
  if (!pill || !b) return;
  pill.style.top = '0';
  pill.style.height = b.offsetHeight + 'px';
  pill.style.width = b.offsetWidth + 'px';
  pill.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
}
function pickService(id) {
  if (!S.services.some((s) => s.id === id)) return;
  S.serviceId = id;
  S.slot = null;
  $$('#svcSeg button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.id === id)));
  moveSegPill();
  updateTicket();
  renderSlots();
}

function renderDays() {
  const box = $('#days');
  const start = today0();
  const days = Array.from({ length: CFG.days }, (_, i) => addDays(start, i));
  box.innerHTML = days
    .map((d) => {
      const key = dayString(d);
      const open = !!hoursFor(key);
      const sel = S.day && dayString(S.day) === key;
      return `<button type="button" class="day" role="radio" data-day="${key}" aria-checked="${sel}" ${open ? '' : 'disabled'} aria-label="${longDate(d)}${open ? '' : ', închis'}">
        <small>${d - start === 0 ? 'Azi' : WD_SHORT[d.getDay()]}</small><b>${d.getDate()}</b></button>`;
    })
    .join('');
  box.onclick = (e) => {
    const b = e.target.closest('.day:not(:disabled)');
    if (b) pickDay(new Date(b.dataset.day + 'T00:00:00'));
  };
  box.onscroll = updateDayArrows;
  updateDayArrows();
  updateMonthLabel();
}
function updateDayArrows() {
  const box = $('#days');
  $('#daysPrev').hidden = box.scrollLeft < 4;
  $('#daysNext').hidden = box.scrollLeft + box.clientWidth >= box.scrollWidth - 4;
}
function updateMonthLabel() {
  const d = S.day || today0();
  $('#monthLabel').textContent = `${cap(MONTHS[d.getMonth()])} ${d.getFullYear()}`;
}
function pickDay(d) {
  S.day = d;
  S.slot = null;
  const key = dayString(d);
  $$('#days .day').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.day === key)));
  updateMonthLabel();
  updateTicket();
  renderSlots();
}

let slotsReq = 0;
async function renderSlots() {
  const box = $('#slots');
  const hint = $('#slotsHint');
  const svc = service();
  if (!svc || !S.day) {
    box.innerHTML = '<div class="slots-empty">Alege serviciul și ziua.</div>';
    hint.textContent = '';
    return;
  }
  const req = ++slotsReq;
  box.innerHTML = Array.from({ length: 8 }, () => '<div class="slot-skel skeleton"></div>').join('');
  hint.textContent = '';
  let booked;
  try {
    booked = await bookedFor(S.day);
  } catch {
    if (req !== slotsReq) return;
    box.innerHTML = '<div class="slots-empty"><b>Nu am putut încărca orele.</b>Verifică internetul și încearcă din nou.</div>';
    return;
  }
  if (req !== slotsReq) return; // între timp s-a ales altă zi sau alt serviciu
  const slots = slotsFor(S.day, svc, booked);
  if (!slots.length) {
    const isToday = dayString(S.day) === dayString(new Date());
    box.innerHTML = `<div class="slots-empty"><b>${isToday ? 'Nu mai sunt ore libere azi.' : 'Ziua e plină.'}</b>Încearcă altă zi din listă.</div>`;
    hint.textContent = '';
    return;
  }
  hint.textContent = `${slots.length} ${slots.length === 1 ? 'oră liberă' : 'ore libere'}`;
  let anyRec = false;
  box.innerHTML =
    slots
      .map((t, i) => {
        const rec = S.smart && isAdjacentStart(t, booked);
        anyRec ||= rec;
        const sel = S.slot && S.slot.getTime() === t.getTime();
        return `<button type="button" class="slot${rec ? ' rec' : ''}" role="radio" aria-checked="${!!sel}" data-t="${t.getTime()}" style="--i:${Math.min(i, 30)}">${formatTime(t)}</button>`;
      })
      .join('') + (anyRec ? '<div class="legend"><i></i>Ore recomandate: imediat după altă programare</div>' : '');
  box.onclick = (e) => {
    const b = e.target.closest('.slot');
    if (!b) return;
    S.slot = new Date(+b.dataset.t);
    $$('#slots .slot').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    updateTicket();
    if (innerWidth < 980) setTimeout(() => $('#bookerSide').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }), 180);
  };
}

function setDigits(el, text) {
  const parts = text.split(':');
  const spans = $$('span', el);
  parts.forEach((p, i) => {
    if (spans[i].textContent === p) return;
    spans[i].textContent = p;
    spans[i].classList.remove('flip');
    void spans[i].offsetWidth; // repornește animația
    spans[i].classList.add('flip');
  });
}
function updateTicket() {
  const svc = service();
  $('#tDate').textContent = S.day ? longDate(S.day) : 'Alege ziua';
  setDigits($('#tTime'), S.slot ? formatTime(S.slot) : '--:--');
  $('#tSvc').textContent = svc ? svc.name : '–';
  $('#tDur').textContent = svc ? `${svc.duration_min} min` : '–';
  $('#tPrice').textContent = svc ? `${price(svc)} lei` : '–';
  updateWeather();
  validateForm();
}
function validateForm() {
  const ok = !!(S.slot && service() && $('#fName').value.trim() && $('#fPhone').value.trim());
  $('#confirmBtn').disabled = !ok;
}

let saving = false;
async function submit(e) {
  e.preventDefault();
  if (saving) return; // un singur apel la o apăsare
  const err = $('#formErr');
  err.textContent = '';
  const name = $('#fName').value.trim();
  const phone = normalizePhone($('#fPhone').value);
  if (!name) return (err.textContent = 'Completează numele.');
  if (!phone.ok) return (err.textContent = phone.error);
  const svc = service();
  if (!svc || !S.slot) return (err.textContent = 'Alege ora.');
  const startsAt = S.slot;
  const endsAt = new Date(startsAt.getTime() + svc.duration_min * 60000);
  saving = true;
  const btn = $('#confirmBtn');
  btn.disabled = true;
  btn.firstElementChild.textContent = 'Se trimite…';
  try {
    if (CFG.liveBooking) {
      const id = await rpc('create_booking', {
        p_service: svc.id,
        p_starts: startsAt.toISOString(),
        p_ends: endsAt.toISOString(),
        p_name: name,
        p_phone: phone.value,
      });
      calendarFn({ action: 'create', bookingId: id }).catch((x) => console.warn('Calendar sync:', x.message));
    } else {
      await new Promise((r) => setTimeout(r, 700));
    }
    S.lastBooking = { svc, startsAt, endsAt };
    showDone();
  } catch (x) {
    if (x.code === '23P01') {
      err.textContent = 'Ora asta tocmai a fost luată. Alege alta.';
      S.booked.delete(dayString(S.day));
      S.slot = null;
      updateTicket();
      renderSlots();
    } else {
      err.textContent = 'Nu s-a putut programa: ' + x.message;
    }
  } finally {
    saving = false;
    btn.firstElementChild.textContent = 'Confirmă programarea';
    validateForm();
  }
}

function showDone() {
  const { svc, startsAt } = S.lastBooking;
  $('#doneText').textContent = `${longDate(startsAt)}, la ${formatTime(startsAt)}. ${svc.name}, ${svc.duration_min} min, ${price(svc)} lei. ${CFG.address}.`;
  $('#demoNote').hidden = CFG.liveBooking;
  const booker = $('#booker');
  booker.classList.add('is-done');
  $('#done').hidden = false;
  booker.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
}
function resetBooking() {
  $('#booker').classList.remove('is-done');
  $('#done').hidden = true;
  S.slot = null;
  S.booked.clear();
  updateTicket();
  renderSlots();
  requestAnimationFrame(moveSegPill);
}
function downloadIcs() {
  const b = S.lastBooking;
  if (!b) return;
  const f = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Papu the Barber//RO', 'BEGIN:VEVENT',
    `UID:${f(b.startsAt)}-${Math.random().toString(36).slice(2)}@papu`,
    `DTSTAMP:${f(new Date())}`, `DTSTART:${f(b.startsAt)}`, `DTEND:${f(b.endsAt)}`,
    `SUMMARY:Papu the Barber · ${b.svc.name}`, `LOCATION:${CFG.address.replace(/,/g, '\\,')}`,
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Programare la Papu', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = 'programare-papu.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function initBooker() {
  renderSeg();
  renderDays();
  // prima zi deschisă
  for (let i = 0; i < CFG.days; i++) {
    const d = addDays(today0(), i);
    if (hoursFor(dayString(d))) { pickDay(d); break; }
  }
  updateTicket();
  $('#daysPrev').onclick = () => $('#days').scrollBy({ left: -264, behavior: 'smooth' });
  $('#daysNext').onclick = () => $('#days').scrollBy({ left: 264, behavior: 'smooth' });
  $('#form').addEventListener('submit', submit);
  $('#fName').addEventListener('input', validateForm);
  $('#fPhone').addEventListener('input', validateForm);
  $('#againBtn').onclick = resetBooking;
  $('#icsBtn').onclick = downloadIcs;
  addEventListener('resize', moveSegPill);
}

// Prima oră liberă, pentru hero și bara de jos (serviciul implicit, de obicei „Tuns”)
async function findNextFree() {
  const svc = service();
  if (!svc) return null;
  for (let i = 0; i < 14; i++) {
    const d = addDays(today0(), i);
    if (!hoursFor(dayString(d))) continue;
    const slots = slotsFor(d, svc, await bookedFor(d));
    if (slots.length) return slots[0];
  }
  return null;
}
async function showNextFree() {
  try {
    const t = await findNextFree();
    if (!t) {
      $('#nextFree').textContent = 'Agenda e plină în zilele următoare';
      return;
    }
    const when = `${relDay(new Date(t.getFullYear(), t.getMonth(), t.getDate()))}, ${formatTime(t)}`;
    $('#nextFree').innerHTML = `Prima oră liberă: <b>${esc(when)}</b>`;
    $('#dockText').textContent = `Liber ${when}`;
  } catch {
    $('#nextFreeChip').style.display = 'none';
  }
}

// ---------------------------------------------------------------- Vremea (Open-Meteo, gratuit, fără cheie)
const SALON = { lat: 46.079049, lon: 23.5613829 }; // Strada Tulnicului, Alba Iulia (OpenStreetMap)
const WX = new Map(); // 'YYYY-MM-DDTHH:00' (ora României) -> { t, a, code, pp, day }

async function loadWeather() {
  const q = new URLSearchParams({
    latitude: SALON.lat, longitude: SALON.lon, timezone: 'Europe/Bucharest', forecast_days: 16,
    hourly: 'temperature_2m,apparent_temperature,weather_code,precipitation_probability,is_day',
  });
  // păstrăm prognoza 30 de minute, ca să nu cerem la fiecare reîncărcare
  let h = null;
  try {
    const c = JSON.parse(sessionStorage.getItem('papu-wx') || 'null');
    if (c && Date.now() - c.at < 30 * 60000) h = c.h;
  } catch { /* cache stricat: îl ignorăm */ }
  for (let attempt = 0; !h && attempt < 3; attempt++) {
    if (attempt) await new Promise((res) => setTimeout(res, 1500 * attempt));
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`).catch(() => null);
    if (r?.ok) h = (await r.json()).hourly;
  }
  if (!h) throw new Error('prognoza nu răspunde');
  try { sessionStorage.setItem('papu-wx', JSON.stringify({ at: Date.now(), h })); } catch { /* plin */ }
  h.time.forEach((t, i) => WX.set(t, { t: h.temperature_2m[i], a: h.apparent_temperature[i], code: h.weather_code[i], pp: h.precipitation_probability[i] ?? 0, day: !!h.is_day[i] }));
}

function wxKind(code, day) {
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (code === 3) return 'cloud';
  if (code === 2 || code === 1) return day ? 'partly' : 'partly-night';
  return day ? 'sun' : 'moon';
}
const WX_WORD = { storm: 'Furtună', snow: 'Ninsoare', rain: 'Ploaie', fog: 'Ceață', cloud: 'Înnorat', partly: 'Parțial noros', 'partly-night': 'Parțial noros', sun: 'Senin', moon: 'Senin' };
function wxAdvice(w, kind) {
  if (kind === 'storm') return 'Furtună: ia umbrela, merită';
  if (kind === 'snow') return 'Ninge: încălțări bune';
  if (kind === 'rain' || w.pp >= 60) return 'Plouă: ia o umbrelă';
  if (w.a < -5) return 'Ger: căciulă și fular';
  if (w.a < 3) return 'Frig: geacă groasă';
  if (w.a < 12) return 'Răcoare: ia o geacă';
  if (w.a < 20) return 'Plăcut: un hanorac ajunge';
  if (w.a < 27) return 'Cald: tricou și gata';
  return 'Caniculă: vino cu apă';
}
function wxIcon(kind) {
  const defs = `<defs>
    <radialGradient id="gSun" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#fff3b0"/><stop offset=".55" stop-color="#ffc83d"/><stop offset="1" stop-color="#f59a1b"/></radialGradient>
    <linearGradient id="gCloud" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#dcd6ce"/></linearGradient>
    <linearGradient id="gMoon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbf3dc"/><stop offset="1" stop-color="#d9c79c"/></linearGradient>
    <filter id="fSh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#5a4020" flood-opacity=".22"/></filter>
    <filter id="fGlow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#ffb020" flood-opacity=".55"/></filter>
  </defs>`;
  const sun = (cx, cy, r) => `<circle class="wx-sun" cx="${cx}" cy="${cy}" r="${r}" fill="url(#gSun)" filter="url(#fGlow)"/>`;
  const moon = (cx, cy, s = 1) => `<path class="wx-sun" transform="translate(${cx} ${cy}) scale(${s})" d="M4-14A14 14 0 1 0 14 6 11 11 0 0 1 4-14z" fill="url(#gMoon)" filter="url(#fSh)"/>`;
  const cloud = (dx = 0, dy = 0, fill = 'url(#gCloud)') => `<g class="wx-cloud" transform="translate(${dx} ${dy})" filter="url(#fSh)" fill="${fill}">
    <circle cx="25" cy="38" r="9"/><circle cx="35" cy="32" r="12"/><circle cx="45" cy="39" r="8"/><rect x="16" y="38" width="37" height="10" rx="5"/></g>`;
  const drops = `<g stroke="#5b8fd6" stroke-width="2.4" stroke-linecap="round"><line class="wx-drop" x1="26" y1="51" x2="24" y2="56"/><line class="wx-drop" x1="35" y1="51" x2="33" y2="56"/><line class="wx-drop" x1="44" y1="51" x2="42" y2="56"/></g>`;
  const flakes = `<g fill="#9fb6d6"><circle class="wx-flake" cx="25" cy="54" r="2"/><circle class="wx-flake" cx="35" cy="54" r="2"/><circle class="wx-flake" cx="44" cy="54" r="2"/></g>`;
  const body = {
    sun: sun(32, 32, 16),
    moon: moon(30, 32, 1.1),
    partly: sun(25, 25, 13) + cloud(4, 6),
    'partly-night': moon(24, 24, .85) + cloud(4, 6),
    cloud: cloud(-8, 0, '#cfc8bf') + cloud(2, 4),
    fog: cloud(0, -2) + `<g stroke="#bdb5aa" stroke-width="2.4" stroke-linecap="round"><line x1="16" y1="53" x2="48" y2="53"/><line x1="22" y1="58" x2="42" y2="58"/></g>`,
    rain: cloud(0, -4) + drops,
    snow: cloud(0, -4) + flakes,
    storm: cloud(0, -4) + `<path d="M34 46l-6 9h5l-3 8 9-11h-5l3-6z" fill="#ffc83d" filter="url(#fGlow)"/>`,
  }[kind];
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${defs}${body}</svg>`;
}
function wxFor(date) {
  const d = new Date(date.getTime() + 30 * 60000); // ora cea mai apropiată
  const key = `${dayString(d)}T${String(d.getHours()).padStart(2, '0')}:00`;
  return WX.get(key);
}
let wxShown = '';
function updateWeather() {
  const box = $('#wx');
  const row = $('#tWx');
  if (!S.slot) {
    box.hidden = true;
    wxShown = '';
    row.textContent = 'Alege ora';
    return;
  }
  const w = wxFor(S.slot);
  if (!w) {
    box.hidden = true;
    wxShown = '';
    row.innerHTML = WX.size ? 'Prognoza apare cu ~2 săptămâni înainte' : 'Indisponibilă acum';
    return;
  }
  const kind = wxKind(w.code, w.day);
  if (wxShown !== kind) $('#wxIcon').innerHTML = wxIcon(kind);
  wxShown = kind;
  $('#wxTemp').textContent = `${Math.round(w.t)}°`;
  $('#wxFeels').innerHTML = `Resimțit ${Math.round(w.a)}°<br>${WX_WORD[kind]}`;
  row.innerHTML = `${esc(wxAdvice(w, kind))} <small>· Open-Meteo</small>`;
  box.hidden = false;
}

// ---------------------------------------------------------------- Drumul până la salon: glisezi și alegi aplicația
const NAV = {
  waze: `https://waze.com/ul?ll=${SALON.lat},${SALON.lon}&navigate=yes`,
  gmaps: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(CFG.address)}`,
  apple: `https://maps.apple.com/?daddr=${encodeURIComponent(CFG.address)}&dirflg=d`,
};
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const ARROW = '<svg viewBox="0 0 12 12"><path d="M1 6.5L11 1 7 11 6 7z" fill="currentColor"/></svg>';

function tilesHTML(z = 16, n = 5) {
  const T = 128; // dale de 256px afișate la 128px: clare pe ecrane retina
  const k = 2 ** z;
  const rad = (SALON.lat * Math.PI) / 180;
  const fx = ((SALON.lon + 180) / 360) * k;
  const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * k;
  const x0 = Math.floor(fx) - Math.floor(n / 2);
  const y0 = Math.floor(fy) - Math.floor(n / 2);
  let imgs = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) imgs += `<img src="https://tile.openstreetmap.org/${z}/${x0 + x}/${y0 + y}.png" alt="" loading="lazy" draggable="false">`;
  return `<div class="ns-tiles" style="grid-template-columns:repeat(${n},${T}px);left:calc(50% - ${(fx - x0) * T}px);top:calc(50% - ${(fy - y0) * T}px)">${imgs}</div>`;
}

const Eta = {
  text: sessionStorage.getItem('papu-eta'),
  els: new Set(),
  render() {
    this.els.forEach((el) => {
      if (this.text) {
        el.className = 'ns-eta';
        el.innerHTML = `${ARROW}${esc(this.text)}`;
        el.title = 'Timp estimat cu mașina';
      } else {
        el.className = 'ns-eta ask';
        el.textContent = this.busy ? 'Calculez…' : 'Cât faci?';
        el.title = 'Folosește locația ta ca să calculeze drumul';
      }
    });
  },
  async compute() {
    if (this.busy || !navigator.geolocation) return;
    this.busy = true;
    this.render();
    try {
      const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 10000, maximumAge: 600000 }));
      const { latitude: la, longitude: lo } = pos.coords;
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${lo},${la};${SALON.lon},${SALON.lat}?overview=false`);
      const j = await r.json();
      const route = j.routes?.[0];
      if (!route) throw new Error('fără rută');
      const min = Math.max(1, Math.round(route.duration / 60));
      this.text = route.distance < 150 ? 'Ai ajuns' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
      sessionStorage.setItem('papu-eta', this.text);
    } catch {
      this.text = null;
    } finally {
      this.busy = false;
      this.render();
    }
  },
};

function mountNavSwipe(host) {
  const big = host.hasAttribute('data-big');
  host.innerHTML = `<div class="navswipe${big ? ' big' : ''}">
    <div class="ns-map" aria-hidden="true">${tilesHTML(16, big ? 7 : 5)}<span class="pin"><i></i></span><small>© OpenStreetMap</small></div>
    <div class="ns-track">
      <div class="ns-fill"></div>
      <button class="ns-knob" type="button" aria-label="Glisează ca să pornești navigarea spre salon">›</button>
      <div class="ns-label"><span>${big ? 'Glisează spre drum' : 'Tulnicului 16'}</span><i class="chev">›››</i><button class="ns-eta" type="button"></button></div>
      <div class="ns-apps">
        <a class="waze" href="${NAV.waze}" target="_blank" rel="noopener"><i></i>Waze</a>
        <a class="gmaps" href="${NAV.gmaps}" target="_blank" rel="noopener"><i></i>Google Maps</a>
        ${IS_IOS ? `<a class="apple" href="${NAV.apple}" target="_blank" rel="noopener"><i></i>Hărți</a>` : ''}
        <button type="button" aria-label="Înapoi">×</button>
      </div>
    </div>
  </div>`;
  const root = host.firstElementChild;
  const track = $('.ns-track', root);
  const knob = $('.ns-knob', root);
  const fill = $('.ns-fill', root);
  const label = $('.ns-label', root);
  const eta = $('.ns-eta', root);
  Eta.els.add(eta);
  eta.onclick = () => Eta.compute();

  let x = 0, max = 0, startX = null, moved = false;
  const apply = () => {
    knob.style.transform = `translateX(${x}px)`;
    fill.style.width = x > 0 ? `${x + 60}px` : '0';
    label.style.opacity = String(Math.max(0, 1 - (x / (max || 1)) * 1.4));
  };
  const complete = () => {
    max = track.clientWidth - knob.offsetWidth - 8;
    x = max;
    apply();
    navigator.vibrate?.(12);
    setTimeout(() => root.classList.add('open'), reduced ? 0 : 320);
  };
  const reset = () => {
    root.classList.remove('open');
    x = 0;
    apply();
  };
  knob.addEventListener('pointerdown', (e) => {
    max = track.clientWidth - knob.offsetWidth - 8;
    startX = e.clientX - x;
    moved = false;
    try { knob.setPointerCapture(e.pointerId); } catch { /* fără captură: tragerea merge cât stai pe buton */ }
    root.classList.add('dragging');
  });
  knob.addEventListener('pointermove', (e) => {
    if (startX == null) return;
    x = Math.min(max, Math.max(0, e.clientX - startX));
    if (x > 4) moved = true;
    apply();
  });
  const release = () => {
    if (startX == null) return;
    startX = null;
    root.classList.remove('dragging');
    if (!moved || x > max * 0.7) complete(); // o atingere simplă merge și ea
    else { x = 0; apply(); }
  };
  knob.addEventListener('pointerup', release);
  knob.addEventListener('pointercancel', release);
  knob.addEventListener('click', (e) => { if (e.detail === 0) complete(); }); // tastatură
  $('.ns-apps button', root).onclick = reset;
}

async function initNav() {
  $$('[data-navswipe]').forEach(mountNavSwipe);
  Eta.render();
  // dacă ai dat deja voie la locație, calculăm drumul singuri
  if (!Eta.text && navigator.permissions) {
    try {
      const p = await navigator.permissions.query({ name: 'geolocation' });
      if (p.state === 'granted') Eta.compute();
    } catch { /* browserul nu știe să întrebe */ }
  }
}

// ---------------------------------------------------------------- Program
function groupWeek() {
  // Lun..Sâm, grupate pe ore identice: „Lun – Vin 10–19 · Sâm 10–15”
  const order = [1, 2, 3, 4, 5, 6, 0];
  const abbr = ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm'];
  const groups = [];
  for (const wd of order) {
    const h = S.weekly.find((x) => x.weekday === wd);
    const sig = !h || h.closed || !h.open_time ? null : `${shortH(h.open_time)}–${shortH(h.close_time)}`;
    const last = groups[groups.length - 1];
    if (last && last.sig === sig) last.to = wd;
    else groups.push({ from: wd, to: wd, sig });
  }
  return groups.filter((g) => g.sig).map((g) => `${abbr[g.from]}${g.from !== g.to ? ' – ' + abbr[g.to] : ''} ${g.sig}`).join(' · ');
}
function openStatus() {
  const now = new Date();
  const h = hoursFor(dayString(now));
  const mins = now.getHours() * 60 + now.getMinutes();
  const toMin = (t) => { const [a, b] = hm(t).split(':').map(Number); return a * 60 + b; };
  if (h && mins >= toMin(h.open_time) && mins < toMin(h.close_time)) return { open: true, text: `Deschis acum · până la ${hm(h.close_time)}` };
  if (h && mins < toMin(h.open_time)) return { open: false, text: `Închis acum · deschide azi la ${hm(h.open_time)}` };
  for (let i = 1; i < 14; i++) {
    const d = addDays(today0(), i);
    const nh = hoursFor(dayString(d));
    if (nh) return { open: false, text: `Închis acum · deschide ${relDay(d)} la ${hm(nh.open_time)}` };
  }
  return { open: false, text: 'Închis acum' };
}
function renderHours() {
  const todayWd = new Date().getDay();
  const order = [1, 2, 3, 4, 5, 6, 0];
  $('#hours').innerHTML = order
    .map((wd) => {
      const h = S.weekly.find((x) => x.weekday === wd);
      const closed = !h || h.closed || !h.open_time;
      return `<li class="${wd === todayWd ? 'today' : ''} ${closed ? 'closed' : ''}"><span>${WD_LIST[wd]}</span><span>${closed ? 'Închis' : `${hm(h.open_time)} – ${hm(h.close_time)}`}</span></li>`;
    })
    .join('');
  const st = openStatus();
  $('#hoursStatus').textContent = st.text;
  $('#hoursDot').classList.toggle('off', !st.open);
  $('#openNow').textContent = st.open ? 'Deschis acum' : 'Închis acum';
  $('#openNow').previousElementSibling.classList.toggle('off', !st.open);
  const g = groupWeek();
  if (g) $('#factHours').textContent = g;
}

// ---------------------------------------------------------------- Galerie + lightbox
const LOCAL_GALLERY = ['fade2', 'beard', 'razor', 'hooks', 'clippers', 'shave', 'fade', 'pole', 'barba'].map((n) => `img/${n}.jpg`);

async function renderGallery() {
  let imgs = [];
  try {
    const posts = await rest('instagram_posts?select=image_path&order=posted_at.desc&limit=9');
    imgs = posts.map((p) => `${CFG.url}/storage/v1/object/public/instagram/${p.image_path}`);
  } catch { /* fără Instagram, rămân pozele locale */ }
  imgs = [...imgs, ...LOCAL_GALLERY].slice(0, 12);
  const box = $('#gallery');
  box.innerHTML = imgs
    .map((src, i) => `<button class="g-item" data-reveal style="--d:${i % 3};--i:${i}" data-i="${i}" aria-label="Deschide fotografia ${i + 1}"><img src="${src}" alt="" loading="lazy"></button>`)
    .join('');
  observeReveals(box);
  box.onclick = (e) => {
    const b = e.target.closest('.g-item');
    if (b) Lightbox.open(+b.dataset.i);
  };
}

const Lightbox = (() => {
  const lb = $('#lightbox');
  let img = null;
  let idx = 0;
  const items = () => $$('#gallery .g-item');
  function fit(nw, nh) {
    const m = innerWidth < 640 ? 16 : 70;
    const s = Math.min((innerWidth - m * 2) / nw, (innerHeight - m * 2) / nh);
    const w = nw * s, h = nh * s;
    return { w, h, x: (innerWidth - w) / 2, y: (innerHeight - h) / 2 };
  }
  function fromThumb(thumb, t) {
    const r = thumb.getBoundingClientRect();
    return `translate(${r.left}px, ${r.top}px) scale(${r.width / t.w}, ${r.height / t.h})`;
  }
  function open(i) {
    idx = i;
    const thumb = items()[i].querySelector('img');
    const t = fit(thumb.naturalWidth || 4, thumb.naturalHeight || 5);
    img = new Image();
    img.className = 'lb-img';
    img.src = thumb.currentSrc || thumb.src;
    img.alt = '';
    Object.assign(img.style, { width: t.w + 'px', height: t.h + 'px', transition: 'none', transform: fromThumb(thumb, t) });
    lb.appendChild(img);
    thumb.style.visibility = 'hidden';
    lb.classList.add('open');
    lb.setAttribute('aria-hidden', 'false');
    document.body.classList.add('locked');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      img.style.transition = '';
      img.style.transform = `translate(${t.x}px, ${t.y}px)`;
    }));
  }
  function close() {
    if (!img) return;
    const thumb = items()[idx].querySelector('img');
    const t = { w: parseFloat(img.style.width), h: parseFloat(img.style.height) };
    img.style.transform = fromThumb(thumb, t);
    lb.classList.remove('open');
    lb.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('locked');
    const el = img;
    img = null;
    const end = () => { el.remove(); thumb.style.visibility = ''; };
    reduced ? end() : el.addEventListener('transitionend', end, { once: true });
    setTimeout(end, 900);
  }
  function go(d) {
    if (!img) return;
    const list = items();
    items()[idx].querySelector('img').style.visibility = '';
    idx = (idx + d + list.length) % list.length;
    const thumb = list[idx].querySelector('img');
    thumb.style.visibility = 'hidden';
    const t = fit(thumb.naturalWidth || 4, thumb.naturalHeight || 5);
    img.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = () => {
      img.src = thumb.currentSrc || thumb.src;
      Object.assign(img.style, { width: t.w + 'px', height: t.h + 'px', transition: 'none', transform: `translate(${t.x}px, ${t.y + 20 * d}px)` });
      requestAnimationFrame(() => {
        img.style.transition = '';
        img.style.transform = `translate(${t.x}px, ${t.y}px)`;
      });
      img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    };
  }
  $('#lbClose').onclick = close;
  $('#lbPrev').onclick = () => go(-1);
  $('#lbNext').onclick = () => go(1);
  lb.addEventListener('click', (e) => { if (e.target === lb || e.target === img) close(); });
  addEventListener('keydown', (e) => {
    if (!img) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  });
  let sx = null;
  lb.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    sx = null;
  });
  return { open };
})();

// ---------------------------------------------------------------- Mișcare
// Titlurile: fiecare cuvânt urcă din spatele unei măști
function splitWords(el) {
  let i = 0;
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) return frag.appendChild(document.createTextNode(' '));
          const w = document.createElement('span');
          w.className = 'w';
          const inner = document.createElement('i');
          inner.style.setProperty('--i', i++);
          inner.textContent = part;
          w.appendChild(inner);
          frag.appendChild(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
    });
  };
  walk(el);
}

const revealIO = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    revealIO.unobserve(e.target);
  }),
  { threshold: 0.12, rootMargin: '0px 0px -8% 0px' }
);
function observeReveals(root = document) {
  $$('[data-reveal], [data-split]:not([data-split="hero"])', root).forEach((el) => revealIO.observe(el));
}

function initMotion() {
  $$('[data-split]').forEach(splitWords);
  observeReveals();

  const nav = $('#nav');
  const hero = $('.hero');
  const head = $('#heroHead');
  const fans = $$('.fan');
  const dock = $('#dock');
  const track = $('#marquee');
  const links = $$('#navLinks a');
  const pill = $('#navPill');
  const sections = links.map((a) => $(a.getAttribute('href')));

  // Bara de jos dispare cât timp ești deja la programare
  let bookingVisible = false;
  new IntersectionObserver(([e]) => { bookingVisible = e.isIntersecting; }, { threshold: 0.05 }).observe($('#programare'));

  // Marquee: conținutul dublat, ca bucla să nu aibă cusătură
  track.innerHTML += track.innerHTML;
  let mx = 0;
  let lastY = scrollY;
  let vel = 0;
  let dir = 1;

  let active = null;
  function setActive(a) {
    if (a === active) return;
    active = a;
    links.forEach((l) => l.classList.toggle('active', l === a));
    if (!a) { pill.style.opacity = '0'; return; }
    pill.style.opacity = '1';
    pill.style.width = a.offsetWidth + 'px';
    pill.style.transform = `translateX(${a.offsetLeft}px)`;
  }

  function frame() {
    const y = scrollY;
    const dy = y - lastY;
    lastY = y;
    if (dy) dir = dy > 0 ? 1 : -1;
    vel += (Math.min(Math.abs(dy), 80) - vel) * 0.12;

    nav.classList.toggle('scrolled', y > 30);

    const hh = hero.offsetHeight;
    if (y < hh * 1.1 && !reduced) {
      const p = Math.min(1, Math.max(0, y / (hh * 0.7)));
      fans.forEach((f) => f.style.setProperty('--p', p.toFixed(4)));
      head.style.transform = `translate3d(0, ${y * 0.22}px, 0)`;
      head.style.opacity = String(1 - p * 0.85);
    }

    if (!reduced) {
      mx -= (0.45 + vel * 0.25) * dir;
      const half = track.scrollWidth / 2;
      if (mx <= -half) mx += half;
      if (mx > 0) mx -= half;
      track.style.transform = `translate3d(${mx}px, 0, 0)`;
    }

    const mark = innerHeight * 0.4;
    let cur = null;
    sections.forEach((s, i) => { if (s && s.getBoundingClientRect().top <= mark) cur = links[i]; });
    setActive(cur);

    dock.classList.toggle('show', y > hh * 0.8 && !bookingVisible && !document.body.classList.contains('menu'));
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  addEventListener('resize', () => { const a = active; active = null; setActive(a); });

  // Lumina care urmărește cursorul pe sticlă
  if (finePointer) {
    document.addEventListener('pointermove', (e) => {
      const el = e.target.closest?.('.spot');
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
    // Butoane „magnetice”
    $$('.magnetic').forEach((b) => {
      const span = b.firstElementChild;
      b.addEventListener('pointermove', (e) => {
        const r = b.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        b.style.transform = `translate(${dx * 0.18}px, ${dy * 0.28}px)`;
        span.style.transform = `translate(${dx * 0.12}px, ${dy * 0.18}px)`;
      });
      b.addEventListener('pointerleave', () => { b.style.transform = ''; span.style.transform = ''; });
    });
    // Fotografia din „Salonul” se înclină ușor după cursor
    const media = $('.about-media');
    const photo = $('.about-photo');
    media.addEventListener('pointermove', (e) => {
      const r = media.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const yy = (e.clientY - r.top) / r.height - 0.5;
      photo.style.transform = `perspective(900px) rotateY(${x * 8}deg) rotateX(${-yy * 8}deg)`;
    });
    media.addEventListener('pointerleave', () => { photo.style.transform = ''; });
  }
  $$('.glass').forEach((g) => g.classList.add('spot'));

  // Meniul de pe telefon
  const burger = $('#burger');
  const toggle = (open) => {
    document.body.classList.toggle('menu', open);
    burger.setAttribute('aria-expanded', String(open));
    $('#sheet').setAttribute('aria-hidden', String(!open));
  };
  burger.onclick = () => toggle(!document.body.classList.contains('menu'));
  $$('#sheet a').forEach((a) => a.addEventListener('click', () => toggle(false)));
}

// Loader: linia aurie arată progresul real (serviciile și programul). Pleacă imediat ce datele sunt gata,
// după minimum 0,9 s (ca să se vadă literele) și cel mult 2,5 s, chiar dacă rețeaua e lentă.
const Intro = (() => {
  const bar = $('#introBar');
  let done = false;
  const set = (p) => bar && bar.style.setProperty('--prog', String(p));
  function finish() {
    if (done) return;
    done = true;
    set(1);
    try { sessionStorage.setItem('papu-v2-intro', '1'); } catch { /* mod privat */ }
    setTimeout(() => {
      document.body.classList.add('ready');
      const h = $('[data-split="hero"]');
      h.style.setProperty('--base', '250ms');
      h.classList.add('in');
    }, 260);
  }
  const seen = document.documentElement.classList.contains('seen');
  const t0 = performance.now();
  requestAnimationFrame(() => set(0.35));
  const minMs = reduced || seen ? 0 : 900;
  setTimeout(finish, seen ? 0 : 2500);
  return {
    progress: set,
    // datele au venit: așteptăm doar cât să se vadă literele
    ready() { setTimeout(finish, Math.max(0, minMs - (performance.now() - t0))); },
  };
})();

// ---------------------------------------------------------------- Pornire
$('#year').textContent = new Date().getFullYear();
initMotion();
initNav();
renderGallery();
loadWeather().then(updateWeather).catch((e) => console.warn('Vremea:', e.message));
load()
  .then(() => {
    Intro.progress(0.8);
    renderServices();
    renderHours();
    initBooker();
    showNextFree();
  })
  .finally(() => Intro.ready())
  .catch((e) => {
    console.error(e);
    $('#services').innerHTML = '<p class="muted">Nu am putut încărca serviciile. Reîncarcă pagina.</p>';
    $('#slots').innerHTML = '<div class="slots-empty"><b>Nu am putut încărca programul.</b>Reîncarcă pagina.</div>';
    $('#nextFreeChip').style.display = 'none';
  });
