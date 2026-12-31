import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { DEMO } from './demo';
import * as Demo from './demo';
import { buildDirectory } from './clients';
import { DEFAULT_WEEKS } from './slots';
import { byPopularity } from './services';
import { hideNickname, withoutHidden } from './arcade/hidden';

// Site-ul public: aici duc linkurile din emailuri (resetare parolă, confirmare email)
export const SITE_URL = 'https://papu.vladvdorin.workers.dev';
export const PRIVACY_URL = `${SITE_URL}/confidentialitate`;

// Pagina a fost deschisă din linkul de resetare a parolei (web). Citim înainte ca Supabase să curețe adresa.
export const OPENED_FROM_RECOVERY =
  Platform.OS === 'web' && typeof window !== 'undefined' && /type=recovery/.test(window.location?.hash || '');

const { supabaseUrl, supabaseAnonKey } = Constants.expoConfig.extra;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  // pe web citim sesiunea din linkurile primite pe email (resetare parolă)
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: Platform.OS === 'web' },
});

function check(result) {
  if (result.error) throw result.error;
  return result.data;
}

// ---- Public (client) ----

export async function fetchServices() {
  return byPopularity(check(await supabase.from('services').select('*').eq('active', true)));
}

export async function fetchInstagramPosts() {
  const rows = check(
    await supabase
      .from('instagram_posts')
      .select('id, caption, permalink, image_path')
      .order('posted_at', { ascending: false })
      .limit(30)
  );
  return rows.map((p) => ({
    ...p,
    imageUrl: supabase.storage.from('instagram').getPublicUrl(p.image_path).data.publicUrl,
  }));
}

export async function fetchWeeklyHours() {
  return check(await supabase.from('weekly_hours').select('*'));
}

export async function fetchDayHours(fromDay, toDay) {
  return check(
    await supabase
      .from('day_hours')
      .select('day, open_time, close_time, closed')
      .gte('day', fromDay)
      .lte('day', toDay)
  );
}

export async function saveDayHours(rows) {
  if (DEMO) return Demo.demoWait();
  return check(await supabase.from('day_hours').upsert(rows));
}

export async function fetchBlockedDays() {
  return check(await supabase.from('blocked_dates').select('day'));
}

// Smart Scheduling: setare globală (citită de toți, schimbată doar de admin)
export async function fetchSmartEnabled() {
  const rows = check(await supabase.from('app_settings').select('value').eq('key', 'smart_scheduling'));
  let v = rows?.[0]?.value;
  // valoarea poate fi salvată ca text JSON ("{\"enabled\": true}") în loc de obiect
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      v = null;
    }
  }
  return !!v?.enabled;
}

export async function saveSmartEnabled(enabled) {
  if (DEMO) return Demo.demoWait();
  return check(await supabase.from('app_settings').upsert({ key: 'smart_scheduling', value: { enabled } }));
}

// Până când pot programa clienții: { weeks } sau { until: 'YYYY-MM-DD' }; null = fără limită (salvat ca weeks: 0).
// Nesetat = limita standard, 2 săptămâni.
export async function fetchBookingHorizon() {
  if (DEMO) return Demo.demoBookingHorizon();
  const rows = check(await supabase.from('app_settings').select('value').eq('key', 'booking_horizon'));
  let v = rows?.[0]?.value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      v = null;
    }
  }
  const until = typeof v?.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.until) ? v.until : null;
  if (until) return { weeks: null, until };
  const w = v?.weeks == null ? DEFAULT_WEEKS : Number(v.weeks);
  return w > 0 ? { weeks: w, until: null } : null;
}

// horizon: { weeks } sau { until } sau null (fără limită)
export async function saveBookingHorizon(horizon) {
  const value = { weeks: horizon?.until ? null : horizon?.weeks || 0, until: horizon?.until || null };
  if (DEMO) return Demo.demoWait().then(() => Demo.setDemoBookingHorizon(value));
  return check(await supabase.from('app_settings').upsert({ key: 'booking_horizon', value }));
}

// Admin: programare adăugată manual (ex. client care a venit fără programare)
// Telefonul e opțional; clientId leagă programarea de contul clientului (o vede și el în „Cont”).
export async function addManualBooking({ serviceId, startsAt, endsAt, clientName, clientPhone, clientId = null }) {
  if (DEMO) return Demo.demoAddBooking({ startsAt, endsAt, clientName, clientPhone });
  const row = check(
    await supabase
      .from('bookings')
      .insert({ service_id: serviceId, starts_at: startsAt, ends_at: endsAt, client_name: clientName, client_phone: clientPhone || '', client_id: clientId, status: 'confirmed' })
      .select('id')
      .single()
  );
  return { id: row.id };
}

export async function fetchBookedRanges(fromISO, toISO) {
  return check(await supabase.rpc('booked_ranges', { from_ts: fromISO, to_ts: toISO }));
}

// Întoarce { id, status, reason }: status 'pending' = peste limita de programări, așteaptă aprobarea lui Papu
// forOther: făcută din cont pentru altă persoană (ex. copilul)
export async function createBooking({ serviceId, startsAt, endsAt, clientName, clientPhone, forOther = false }) {
  // DEMO: nu creăm programări reale
  if (DEMO) return Demo.demoCreateBooking({ startsAt, endsAt, clientName, clientPhone });
  // Funcția din baza de date merge și pentru vizitatori (fără cont).
  // Dacă slotul a fost luat între timp, constrângerea de excludere respinge programarea.
  const args = { p_service: serviceId, p_starts: startsAt, p_ends: endsAt, p_name: clientName, p_phone: clientPhone };
  if (forOther) {
    const other = await supabase.rpc('request_booking_for', args);
    // migration-19 nerulată încă: programarea se face oricum, doar fără eticheta „pentru altcineva”
    if (other.error?.code !== 'PGRST202') return check(other);
  }
  const res = await supabase.rpc('request_booking', args);
  // migration-17 nerulată încă: funcția veche, fără aprobare
  if (res.error?.code === 'PGRST202') return { id: check(await supabase.rpc('create_booking', args)), status: 'confirmed' };
  return check(res);
}

// Apelează funcția calendar-sync. Pentru acțiunile de admin trimite automat tokenul de sesiune.
export async function calendar(action, body = {}) {
  if (DEMO && action !== 'busy') return {};
  const { data, error } = await supabase.functions.invoke('calendar-sync', {
    body: { action, ...body },
  });
  if (error) throw error;
  return data;
}

// Intervalele ocupate din Google Calendar, ca { starts_at, ends_at } (la fel ca booked_ranges)
export async function fetchCalendarBusy(fromISO, toISO) {
  const { busy } = await calendar('busy', { from: fromISO, to: toISO });
  return busy.map((b) => ({ starts_at: b.start, ends_at: b.end, external: true }));
}

// ---- Conturi clienți ----

export async function signUpClient({ email, password, firstName, lastName, phone, birthDate, marketingConsent }) {
  if (DEMO) return Demo.demoWait().then(() => Demo.demoAuth.signIn());
  // Profilul se creează automat de trigger-ul din migrare, din aceste date
  return check(
    await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          first_name: firstName,
          last_name: lastName,
          phone,
          birth_date: birthDate || null,
          marketing_consent: !!marketingConsent,
        },
      },
    })
  );
}

export async function fetchMyProfile() {
  if (DEMO) return Demo.demoAuth.session() ? Demo.demoProfile : null;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return null;
  return check(await supabase.from('profiles').select('*').eq('id', userData.user.id).maybeSingle());
}

const PROMO_COLS = ', for_other, price_ron, promo_label';
export async function fetchMyBookings() {
  if (DEMO) return Demo.demoAuth.session() ? Demo.demoMyBookings() : [];
  // Filtrul pe client_id e necesar: pentru admin, politica de admin ar întoarce programările tuturor
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  const base = (extra) =>
    supabase
      .from('bookings')
      .select(`id, starts_at, ends_at, status, client_name, client_phone${extra}, services(name, price_ron, duration_min)`)
      .eq('client_id', userData.user.id)
      .order('starts_at', { ascending: false })
      .limit(50);
  const res = await base(PROMO_COLS);
  return check(res.error?.code === '42703' ? await base('') : res); // 42703 = migration-19 nerulată încă
}

// ---- Lista de așteptare (doar cu cont) ----

function todayRO() {
  // ziua curentă în România, ca AAAA-LL-ZZ
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
}

export async function fetchMyWaitlist() {
  if (DEMO) return Demo.demoAuth.session() ? Demo.demoMyWaitlist() : [];
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];
  return check(
    await supabase
      .from('waitlist')
      .select('id, day, freed_at, services(name)')
      .eq('client_id', userData.user.id)
      .gte('day', todayRO())
      .order('day')
  );
}

// day: AAAA-LL-ZZ. Dacă ești deja pe listă pentru ziua aceea, doar actualizează serviciul.
export async function joinWaitlist(day, serviceId) {
  if (DEMO) return Demo.demoWait();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('Intră în cont ca să te pui pe lista de așteptare.');
  return check(
    await supabase
      .from('waitlist')
      .upsert({ client_id: userData.user.id, day, service_id: serviceId, freed_at: null }, { onConflict: 'client_id,day' })
  );
}

export async function leaveWaitlist(id) {
  if (DEMO) return Demo.demoWait();
  return check(await supabase.from('waitlist').delete().eq('id', id));
}

export async function cancelMyBooking(id) {
  if (DEMO) return Demo.demoWait();
  // Întâi anularea (dacă eșuează, programarea rămâne și în calendar), apoi ștergerea din Google Calendar
  await markCancelled(id, 'client');
  try {
    await calendar('delete', { bookingId: id });
  } catch (e) {
    console.warn('Calendar delete:', e.message);
  }
}

// Marchează programarea anulată și de unde: 'client' (din „Contul meu”) sau 'admin' (din tabul Admin).
// Dacă migration-13 nu e rulată încă (coloana lipsește), anulează fără această informație.
async function markCancelled(id, by) {
  const res = await supabase.from('bookings').update({ status: 'cancelled', cancelled_by: by }).eq('id', id);
  if (res.error && (res.error.code === 'PGRST204' || res.error.code === '42703')) {
    return check(await supabase.from('bookings').update({ status: 'cancelled' }).eq('id', id));
  }
  return check(res);
}

// ---- Auth (admin) ----

export async function signIn(email, password) {
  if (DEMO) return Demo.demoWait().then(() => Demo.demoAuth.signIn());
  return check(await supabase.auth.signInWithPassword({ email, password }));
}

// Trimite emailul cu linkul de resetare; linkul deschide site-ul, unde se alege parola nouă
export async function sendPasswordReset(email) {
  if (DEMO) return Demo.demoWait();
  return check(await supabase.auth.resetPasswordForEmail(email, { redirectTo: SITE_URL }));
}

export async function signOut() {
  if (DEMO) return Demo.demoAuth.signOut();
  // telefonul nu mai trebuie să primească notificările acestui cont după delogare
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData?.user?.id;
  if (uid) {
    await Promise.all([
      supabase.from('client_push_tokens').delete().eq('user_id', uid),
      supabase.from('admin_push_tokens').delete().eq('user_id', uid),
    ]).catch(() => {});
  }
  await supabase.auth.signOut();
}

// Șterge definitiv contul clientului (vezi supabase/migration-18-stergere-cont.sql).
// bookingIds: programările viitoare, ale căror evenimente se scot din Google Calendar cât mai suntem conectați.
export async function deleteMyAccount(bookingIds = []) {
  if (DEMO) return Demo.demoWait().then(() => Demo.demoAuth.signOut());
  // întâi verificăm că ștergerea e posibilă, ca să nu rămână făcută pe jumătate
  const ready = await supabase.rpc('delete_my_account', { p_confirm: false });
  if (ready.error?.code === 'PGRST202') throw new Error('Ștergerea nu e disponibilă momentan. Sună la 0745 210 590 și îți ștergem noi contul.');
  check(ready);
  for (const id of bookingIds) {
    await calendar('delete', { bookingId: id }).catch((e) => console.warn('Calendar delete:', e.message));
  }
  check(await supabase.rpc('delete_my_account', { p_confirm: true }));
  await supabase.auth.signOut({ scope: 'local' }); // contul nu mai există pe server; curățăm doar telefonul
}

export async function getSession() {
  if (DEMO) return Demo.demoAuth.session();
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export async function isAdmin() {
  if (DEMO) return process.env.EXPO_PUBLIC_DEMO_ROLE !== 'client' && !!Demo.demoAuth.session(); // client = capturi fără Admin
  return check(await supabase.rpc('is_admin'));
}

// ---- Admin ----

export async function fetchBookings(fromISO, toISO) {
  if (DEMO) return Demo.demoAdminBookings(fromISO, toISO);
  // Confirmate + cele anulate de client (ca Papu să-l poată suna). Cele anulate de Papu nu mai apar.
  const base = (extra = '') =>
    supabase
      .from('bookings')
      .select(`id, starts_at, ends_at, client_name, client_phone, status${extra}, services(name, price_ron)`)
      .gte('starts_at', fromISO)
      .lt('starts_at', toISO)
      .order('starts_at');
  let res = await base(PROMO_COLS).or('status.eq.confirmed,cancelled_by.eq.client');
  if (res.error?.code === '42703') res = await base().or('status.eq.confirmed,cancelled_by.eq.client'); // migration-19 nerulată
  // 42703 = coloana cancelled_by nu există încă (migration-13 nerulată): arătăm doar confirmatele
  if (res.error?.code === '42703') return check(await base().eq('status', 'confirmed'));
  return check(res);
}

// Cererile peste limita anti-spam, care așteaptă răspunsul lui Papu (doar cele viitoare)
export async function fetchPendingBookings() {
  if (DEMO) return Demo.demoPendingBookings();
  const res = await supabase
    .from('bookings')
    .select('id, starts_at, ends_at, client_name, client_phone, status, approval_reason, services(name, price_ron)')
    .eq('status', 'pending')
    .gt('starts_at', new Date().toISOString())
    .order('starts_at');
  if (res.error?.code === '42703') return []; // migration-17 nerulată încă
  return check(res);
}

export async function approveBooking(id) {
  if (DEMO) return Demo.demoAnswer(id, true);
  const rows = check(await supabase.from('bookings').update({ status: 'confirmed' }).eq('id', id).eq('status', 'pending').select('id'));
  if (!rows.length) throw new Error('Cererea nu mai există. Poate a retras-o clientul.');
}

export async function rejectBooking(id) {
  if (DEMO) return Demo.demoAnswer(id, false);
  check(await supabase.from('bookings').update({ status: 'cancelled', cancelled_by: 'admin' }).eq('id', id).eq('status', 'pending').select('id'));
}

// Schimbă durata unei programări. Timpul eliberat devine imediat disponibil pentru clienți.
// Dacă se suprapune cu programarea următoare, baza de date refuză (cod 23P01).
export async function setBookingDuration(b, minutes) {
  const endsAt = new Date(new Date(b.starts_at).getTime() + minutes * 60000).toISOString();
  if (DEMO) return Demo.demoSetEnd(b.id, endsAt);
  const rows = check(await supabase.from('bookings').update({ ends_at: endsAt }).eq('id', b.id).eq('status', 'confirmed').select('id'));
  if (!rows.length) throw new Error('Programarea nu mai e activă.');
}

// Evenimentul din Google Calendar după o schimbare: îl ștergem pe cel vechi și îl creăm din nou, cu ora nouă de final
export async function refreshCalendarEvent(id) {
  await calendar('delete', { bookingId: id });
  await calendar('create', { bookingId: id });
}

// Clienții cunoscuți (conturi + cei din programările trecute), pentru căutarea din „Adaugă programare”
export async function fetchClients() {
  if (DEMO) return buildDirectory(Demo.demoClients());
  const [profiles, bookings] = await Promise.all([
    supabase.from('profiles').select('id, first_name, last_name, phone').order('created_at', { ascending: false }).limit(1000),
    supabase.from('bookings').select('client_name, client_phone, service_id, starts_at').order('starts_at', { ascending: false }).limit(1000),
  ]);
  return buildDirectory({ profiles: check(profiles), bookings: check(bookings) });
}

export async function cancelBooking(id) {
  if (DEMO) return Demo.demoWait();
  return markCancelled(id, 'admin');
}

export async function fetchAllServices() {
  return byPopularity(check(await supabase.from('services').select('*')));
}

export async function saveService(service) {
  if (DEMO) return Demo.demoWait();
  return check(await supabase.from('services').upsert(service));
}

const PHOTO_PATH = '/object/public/services/';
// Încarcă poza unui serviciu și întoarce adresa ei publică. Nume nou de fiecare dată, ca să nu rămână poza veche în cache.
export async function uploadServicePhoto(uri) {
  if (DEMO) return Demo.demoWait().then(() => uri);
  const data = await (await fetch(uri)).arrayBuffer();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  check(await supabase.storage.from('services').upload(path, data, { contentType: 'image/jpeg', cacheControl: '31536000' }));
  return supabase.storage.from('services').getPublicUrl(path).data.publicUrl;
}
export async function deleteServicePhoto(url) {
  if (DEMO || !url?.includes(PHOTO_PATH)) return;
  await supabase.storage.from('services').remove([url.split(PHOTO_PATH)[1]]);
}

export async function saveWeeklyHours(rows) {
  if (DEMO) return Demo.demoWait();
  return check(await supabase.from('weekly_hours').upsert(rows));
}

export async function addBlockedDay(day, reason) {
  if (DEMO) return Demo.demoWait();
  return check(await supabase.from('blocked_dates').upsert({ day, reason }));
}

export async function removeBlockedDay(day) {
  if (DEMO) return Demo.demoWait();
  return check(await supabase.from('blocked_dates').delete().eq('day', day));
}

// ---- Papu Arcade (vezi supabase/migration-4-arcade.sql) ----

export async function arcadeMyProfile() {
  return check(await supabase.rpc('arcade_my_profile'));
}

export async function arcadeSetProfile(nickname, optIn) {
  if (DEMO) return null;
  return check(await supabase.rpc('arcade_set_profile', { p_nickname: nickname, p_opt_in: optIn }));
}

// payload: { client_id, game, mode, challenge_date, score, accuracy, completion, speed,
//            consistency, time_ms, max_combo, mistakes, samples }
export async function arcadeSubmit(payload) {
  if (DEMO) return null;
  return check(
    await supabase.rpc('arcade_submit', {
      p_client_id: payload.client_id,
      p_game: payload.game,
      p_mode: payload.mode,
      p_challenge_date: payload.challenge_date,
      p_score: payload.score,
      p_accuracy: payload.accuracy,
      p_completion: payload.completion,
      p_speed: payload.speed,
      p_consistency: payload.consistency,
      p_time_ms: payload.time_ms,
      p_max_combo: payload.max_combo,
      p_mistakes: payload.mistakes,
      p_samples: payload.samples,
    })
  );
}

export async function arcadeMyScores(limit = 50) {
  return check(await supabase.rpc('arcade_my_scores', { p_limit: limit }));
}

export async function arcadeLeaderboard({ game, mode, period, date = null, limit = 50 }) {
  return check(
    await supabase.rpc('arcade_leaderboard', {
      p_game: game,
      p_mode: mode,
      p_period: period,
      p_date: date,
      p_limit: limit,
    })
  );
}

export async function arcadeMyRank({ game, mode, period, date = null }) {
  return check(
    await supabase.rpc('arcade_my_rank', { p_game: game, p_mode: mode, p_period: period, p_date: date })
  );
}

// ---- Flappy Scissors (vezi supabase/migration-5-flappy.sql) ----
export async function flappySubmit({ client_id, score, duration_ms }) {
  if (DEMO) return null;
  return check(
    await supabase.rpc('flappy_submit', { p_client_id: client_id, p_score: score, p_duration_ms: duration_ms })
  );
}

export async function flappyLeaderboard({ period = 'week', limit = 5 } = {}) {
  if (DEMO) return withoutHidden(Demo.demoBoard());
  return withoutHidden(check(await supabase.rpc('flappy_leaderboard', { p_period: period, p_limit: limit })));
}

// ---- Papu Run (vezi supabase/migration-6-run.sql) ----
export async function runSubmit({ client_id, score, distance_m, coins, duration_ms }) {
  if (DEMO) return null;
  return check(
    await supabase.rpc('run_submit', {
      p_client_id: client_id,
      p_score: score,
      p_distance_m: distance_m,
      p_coins: coins,
      p_duration_ms: duration_ms,
    })
  );
}

export async function runLeaderboard({ period = 'week', limit = 5 } = {}) {
  if (DEMO) return withoutHidden(Demo.demoBoard());
  return withoutHidden(check(await supabase.rpc('run_leaderboard', { p_period: period, p_limit: limit })));
}

// ---- Hair Snake (vezi supabase/migration-15-snake.sql) ----
export async function snakeSubmit({ client_id, score, tufts, golden, duration_ms }) {
  if (DEMO) return null;
  return check(
    await supabase.rpc('snake_submit', {
      p_client_id: client_id,
      p_score: score,
      p_tufts: tufts,
      p_golden: golden,
      p_duration_ms: duration_ms,
    })
  );
}

export async function snakeLeaderboard({ period = 'week', limit = 5 } = {}) {
  if (DEMO) return withoutHidden(Demo.demoBoard());
  return withoutHidden(check(await supabase.rpc('snake_leaderboard', { p_period: period, p_limit: limit })));
}

// ---- Porecle raportate (vezi supabase/migration-19-promotii-altcineva-porecle.sql) ----

// Raportează porecla la Papu și o ascunde imediat pe telefonul celui care a raportat
export async function reportNickname(nickname) {
  await hideNickname(nickname);
  if (DEMO) return Demo.demoWait();
  return check(await supabase.rpc('arcade_report', { p_nickname: nickname }));
}
export async function fetchReportedNicknames() {
  if (DEMO) return Demo.demoReported();
  const res = await supabase.rpc('arcade_reported');
  return res.error?.code === 'PGRST202' ? [] : check(res);
}
// action: 'ok' (rămâne), 'hide' (trebuie să aleagă alta), 'block' (nu mai apare în clasament)
export async function moderateNickname(r, action) {
  if (DEMO) return Demo.demoModerate(r);
  return check(await supabase.rpc('arcade_moderate', { p_user: r.user_id, p_nickname: r.nickname, p_action: action }));
}

// ---- Promoții ----

const NEEDS_19 = 'Promoțiile nu sunt pornite încă pe server: rulează migration-19 în Supabase → SQL Editor.';
const missing19 = (e) => ['PGRST202', 'PGRST205', '42P01'].includes(e?.code);

// Promoțiile mele, cu zilele în care se aplică. Fără cont: doar cele deschise tuturor.
export async function fetchMyPromos() {
  if (DEMO) return Demo.demoMyPromos();
  const res = await supabase.rpc('my_promotions');
  return missing19(res.error) ? [] : check(res);
}

// Admin: toate promoțiile, cele noi primele, fiecare cu numărul de programări care au folosit-o
export async function fetchPromotions() {
  if (DEMO) return Demo.demoPromotions();
  const res = await supabase.from('promotions').select('*').order('created_at', { ascending: false });
  if (missing19(res.error)) throw new Error(NEEDS_19);
  const used = check(await supabase.from('bookings').select('promo_ids').not('promo_ids', 'is', null).neq('status', 'cancelled').limit(1000));
  return check(res).map((p) => ({ ...p, used: used.filter((b) => b.promo_ids.includes(p.id)).length }));
}
export async function savePromotion({ used, ...promo }) {
  if (DEMO) return Demo.demoSavePromotion(promo);
  return check(await supabase.from('promotions').upsert(promo).select('*').single());
}
export async function deletePromotion(id) {
  if (DEMO) return Demo.demoDeletePromotion(id);
  return check(await supabase.from('promotions').delete().eq('id', id));
}
// { count, auto }: la câți clienți ajunge anunțul și dacă e pornită trimiterea zilnică de ziua clientului
export async function fetchPromoReach(audience, clientId = null) {
  if (DEMO) return { count: audience === 'one' ? 1 : 14, auto: true };
  return check(await supabase.rpc('promo_reach', { p_audience: audience, p_client: clientId }));
}
export async function announcePromotion(id) {
  if (DEMO) return Demo.demoWait().then(() => 14);
  return check(await supabase.rpc('promo_announce', { p_id: id }));
}
