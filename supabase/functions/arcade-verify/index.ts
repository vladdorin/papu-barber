// Supabase Edge Function: verifică scorurile Papu Arcade.
// Recalculează scorul din traseul trimis, cu același motor ca în aplicație (engine.js).
// Dacă rezultatul e identic, scorul devine verified = true (apare ca „verificat” în clasament).
//
// Apel (din Terminal sau dintr-un cron), cu secretul de mai jos:
//   curl -X POST https://<proiect>.supabase.co/functions/v1/arcade-verify \
//     -H "Authorization: Bearer $ARCADE_VERIFY_SECRET"
//
// Secrete necesare (supabase secrets set ...):
//   ARCADE_VERIFY_SECRET   (un șir lung, ales de tine; nu-l pune în aplicație)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (existente, puse automat)
//
// Limitare: verificarea confirmă doar că scorul corespunde traseului trimis.
// Un client care falsifică întregul traseu poate trece verificarea.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { RANKED, dailyChallenge, scoreSession } from './engine.js';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const SECRET = Deno.env.get('ARCADE_VERIFY_SECRET') ?? '';
const BATCH = 200;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function configFor(row: { mode: string; challenge_date: string | null }) {
  if (row.mode === 'ranked') return RANKED;
  if (row.mode === 'daily' && row.challenge_date) {
    return { ...dailyChallenge(row.challenge_date), dateKey: row.challenge_date };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!SECRET || req.headers.get('Authorization') !== `Bearer ${SECRET}`) {
    return json({ error: 'unauthorized' }, 401);
  }

  const { data: rows, error } = await admin
    .from('arcade_scores')
    .select('id, mode, challenge_date, score, accuracy, completion, speed, consistency, time_ms, max_combo, mistakes, samples')
    .eq('verified', false)
    .order('created_at', { ascending: true })
    .limit(BATCH);
  if (error) return json({ error: error.message }, 500);

  let verified = 0;
  let mismatched = 0;
  for (const row of rows ?? []) {
    const config = configFor(row);
    if (!config) {
      mismatched++;
      continue;
    }
    const r = scoreSession(config, row.samples as number[]);
    const same =
      r.score === row.score &&
      r.accuracy === row.accuracy &&
      r.completion === row.completion &&
      r.speed === row.speed &&
      r.consistency === row.consistency &&
      r.timeMs === row.time_ms &&
      r.maxCombo === row.max_combo &&
      r.mistakes === row.mistakes;

    if (same) {
      const { error: upErr } = await admin
        .from('arcade_scores')
        .update({ verified: true, samples: [] }) // traseul nu mai e nevoie după verificare
        .eq('id', row.id);
      if (!upErr) verified++;
    } else {
      mismatched++;
    }
  }

  return json({ checked: rows?.length ?? 0, verified, mismatched });
});
