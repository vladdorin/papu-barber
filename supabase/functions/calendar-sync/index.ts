// Supabase Edge Function: sincronizare cu Google Calendar-ul lui Papu.
// Acțiuni:
//   busy    -> returnează intervalele ocupate din calendar (public, doar intervale, fără detalii)
//   create  -> creează evenimentul pentru o programare (public, idempotent)
//   delete  -> șterge evenimentul la anulare (admin, sau clientul pentru programările lui)
//
// Secrete necesare (supabase secrets set ...):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN
//   GOOGLE_CALENDAR_ID (opțional, implicit "primary")

import { createClient } from 'npm:@supabase/supabase-js@2';

// Cheia de server: noile chei Supabase (SUPABASE_SECRET_KEYS, JSON { nume: cheie }) au prioritate;
// cheia veche service_role nu mai funcționează dacă proiectul are cheile vechi dezactivate.
function serverKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const keys = JSON.parse(raw) as Record<string, string>;
      const k = keys.default ?? Object.values(keys)[0];
      if (k) return k;
    } catch {
      // format neașteptat: folosim cheia veche
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, serverKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const CAL_ID = Deno.env.get('GOOGLE_CALENDAR_ID') ?? 'primary';
const CAL_URL = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CAL_ID)}`;
const TZ = 'Europe/Bucharest';

// CORS: aplicația web (browser) face întâi o cerere OPTIONS; fără aceste antete, browserul blochează apelul
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Codul scurt al serviciului în calendar: Tuns = T, Tuns + Barbă = T&B, Barbă = B; altfel numele întreg
function serviceCode(name: string): string {
  const n = (name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const tuns = n.includes('tuns');
  const barba = n.includes('barb');
  if (tuns && barba) return 'T&B';
  if (tuns) return 'T';
  if (barba) return 'B';
  return name;
}

// Titlul evenimentului: Nume - ora - tip (ex. „Ion Pop - 17:00 - T&B”), ora în fusul orar al salonului
function eventTitle(clientName: string, startsAt: string, serviceName: string): string {
  const time = new Date(startsAt).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: TZ });
  return `${clientName} - ${time} - ${serviceCode(serviceName)}`;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

async function googleAccessToken(): Promise<string> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      refresh_token: Deno.env.get('GOOGLE_REFRESH_TOKEN')!,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error('Google token: ' + (await res.text()));
  return (await res.json()).access_token;
}

// Returnează utilizatorul logat (id) și dacă e admin. Null dacă nu e logat.
async function getCaller(req: Request): Promise<{ id: string; isAdmin: boolean } | null> {
  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: row } = await admin
    .from('admins')
    .select('user_id')
    .eq('user_id', data.user.id)
    .maybeSingle();
  return { id: data.user.id, isAdmin: !!row };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  try {
    const body = await req.json();
    const { action } = body;

    if (action === 'busy') {
      const token = await googleAccessToken();
      const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ timeMin: body.from, timeMax: body.to, items: [{ id: CAL_ID }] }),
      });
      if (!res.ok) throw new Error('freeBusy: ' + (await res.text()));
      const data = await res.json();
      // cheia răspunsului poate diferi de ID-ul cerut (ex. „primary” vs adresa de email)
      const cal = data.calendars?.[CAL_ID] ?? Object.values(data.calendars ?? {})[0];
      if (cal?.errors?.length) throw new Error('freeBusy: ' + JSON.stringify(cal.errors));
      return json({ busy: cal?.busy ?? [] });
    }

    if (action === 'create') {
      const { data: b, error } = await admin
        .from('bookings')
        .select('*, services(name)')
        .eq('id', body.bookingId)
        .single();
      if (error || !b) return json({ error: 'booking not found', detail: error?.message ?? null }, 404);
      if (b.google_event_id) return json({ ok: true, skipped: true });
      // anulată între timp (ex. clientul a anulat imediat): nu mai creăm evenimentul
      if (b.status !== 'confirmed') return json({ ok: true, skipped: 'cancelled' });

      const token = await googleAccessToken();
      const res = await fetch(`${CAL_URL}/events`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary: eventTitle(b.client_name, b.starts_at, b.services.name),
          description: `${b.services.name}\nTelefon: ${b.client_phone}\nProgramare din aplicația Papu the Barber. Plata la salon.`,
          start: { dateTime: b.starts_at, timeZone: TZ },
          end: { dateTime: b.ends_at, timeZone: TZ },
          // fără notificări pentru programări (nu folosim memento-ul implicit al calendarului)
          reminders: { useDefault: false, overrides: [] },
          // eticheta ascunsă: după ea găsim evenimentul la anulare, chiar dacă ID-ul nu s-a salvat
          extendedProperties: { private: { bookingId: b.id } },
        }),
      });
      if (!res.ok) throw new Error('events.insert: ' + (await res.text()));
      const event = await res.json();
      const { error: saveErr } = await admin.from('bookings').update({ google_event_id: event.id }).eq('id', b.id);
      // dacă a fost anulată cât timp cream evenimentul, îl ștergem imediat
      const { data: again } = await admin.from('bookings').select('status').eq('id', b.id).single();
      if (again && again.status !== 'confirmed') {
        await fetch(`${CAL_URL}/events/${encodeURIComponent(event.id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
        await admin.from('bookings').update({ google_event_id: null }).eq('id', b.id);
        return json({ ok: true, skipped: 'cancelled' });
      }
      if (saveErr) return json({ ok: true, eventId: event.id, warning: 'google_event_id nesalvat: ' + saveErr.message });
      return json({ ok: true, eventId: event.id });
    }

    if (action === 'delete') {
      const caller = await getCaller(req);
      if (!caller) return json({ error: 'forbidden' }, 403);

      const { data: b, error } = await admin
        .from('bookings')
        .select('google_event_id, client_id, client_name, starts_at, ends_at, services(name)')
        .eq('id', body.bookingId)
        .single();
      if (error || !b) return json({ error: 'booking not found', detail: error?.message ?? null }, 404);
      // Adminul poate șterge orice; clientul doar programările proprii
      if (!caller.isAdmin && b.client_id !== caller.id) return json({ error: 'forbidden' }, 403);

      const token = await googleAccessToken();
      const auth = { Authorization: `Bearer ${token}` };
      const ids = new Set<string>();
      if (b.google_event_id) ids.add(b.google_event_id);

      // 1) după eticheta ascunsă (evenimentele create de acum încolo)
      const byTag = await fetch(
        `${CAL_URL}/events?privateExtendedProperty=${encodeURIComponent('bookingId=' + body.bookingId)}&showDeleted=false&maxResults=50`,
        { headers: auth }
      );
      if (byTag.ok) for (const e of (await byTag.json()).items ?? []) ids.add(e.id);

      // 2) după ora și titlul programării (evenimentele vechi, fără etichetă)
      const title = eventTitle(b.client_name, b.starts_at, (b.services as { name: string } | null)?.name ?? '');
      const byTime = await fetch(
        `${CAL_URL}/events?timeMin=${encodeURIComponent(b.starts_at)}&timeMax=${encodeURIComponent(b.ends_at)}&singleEvents=true&showDeleted=false&maxResults=50`,
        { headers: auth }
      );
      if (byTime.ok) {
        for (const e of (await byTime.json()).items ?? []) {
          const sameStart = new Date(e.start?.dateTime ?? 0).getTime() === new Date(b.starts_at).getTime();
          if (sameStart && e.summary === title) ids.add(e.id);
        }
      }

      let deleted = 0;
      for (const id of ids) {
        const res = await fetch(`${CAL_URL}/events/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth });
        // 404/410 = evenimentul nu mai există (șters manual); nu e eroare
        if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error('events.delete: ' + (await res.text()));
        if (res.ok) deleted += 1;
      }
      await admin.from('bookings').update({ google_event_id: null }).eq('id', body.bookingId);
      return json({ ok: true, deleted });
    }

    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
