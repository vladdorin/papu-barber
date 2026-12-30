// Supabase Edge Function: sincronizează ultimele postări Instagram ale lui Papu.
// Pentru fiecare postare nouă descarcă imaginea în Storage (linkurile Instagram expiră)
// și șterge din aplicație postările care nu mai există pe Instagram.
//
// Tokenul Instagram stă în tabelul app_settings, cu cheia 'ig_token'. Îl inserezi o singură dată
// (vezi README). Funcția îl reînnoiește singură, la fiecare 30 de zile.
//
// Apelată zilnic de GitHub Actions (.github/workflows/instagram-sync.yml).

import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);
const GRAPH = 'https://graph.instagram.com';
const MAX_POSTS = 30;
const REFRESH_AFTER_DAYS = 30;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function getToken(): Promise<string> {
  const { data: row } = await db
    .from('app_settings')
    .select('value, updated_at')
    .eq('key', 'ig_token')
    .maybeSingle();
  if (!row) throw new Error("Lipsește tokenul: inserează 'ig_token' în app_settings");

  const ageDays = (Date.now() - new Date(row.updated_at).getTime()) / 86400000;
  if (ageDays < REFRESH_AFTER_DAYS) return row.value;

  const res = await fetch(
    `${GRAPH}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(row.value)}`,
  );
  if (!res.ok) throw new Error('Reînnoire token eșuată: ' + (await res.text()));
  const fresh = await res.json();
  await db.from('app_settings').upsert({
    key: 'ig_token',
    value: fresh.access_token,
    updated_at: new Date().toISOString(),
  });
  return fresh.access_token;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  try {
    const token = await getToken();
    const fields = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp';
    const res = await fetch(
      `${GRAPH}/me/media?fields=${fields}&limit=${MAX_POSTS}&access_token=${encodeURIComponent(token)}`,
    );
    if (!res.ok) throw new Error('Instagram media: ' + (await res.text()));
    const { data: media } = await res.json();

    let added = 0;
    for (const m of media as any[]) {
      const { data: existing } = await db
        .from('instagram_posts')
        .select('id')
        .eq('id', m.id)
        .maybeSingle();
      if (existing) continue;

      // Video: imaginea de copertă. Imagine sau carusel: media_url.
      const src = m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url;
      if (!src) continue;

      const img = await fetch(src);
      if (!img.ok) continue;
      const bytes = new Uint8Array(await img.arrayBuffer());
      const path = `${m.id}.jpg`;

      const { error: upErr } = await db.storage.from('instagram').upload(path, bytes, {
        contentType: img.headers.get('content-type') ?? 'image/jpeg',
        upsert: true,
      });
      if (upErr) throw upErr;

      const { error: rowErr } = await db.from('instagram_posts').upsert({
        id: m.id,
        caption: m.caption ?? null,
        permalink: m.permalink,
        image_path: path,
        posted_at: m.timestamp,
      });
      if (rowErr) throw rowErr;
      added++;
    }

    // Șterge postările care nu mai există pe Instagram
    const liveIds = new Set((media as any[]).map((m) => m.id));
    const { data: stored } = await db.from('instagram_posts').select('id, image_path');
    const gone = (stored ?? []).filter((p) => !liveIds.has(p.id));
    if (gone.length) {
      await db.storage.from('instagram').remove(gone.map((p) => p.image_path));
      await db.from('instagram_posts').delete().in('id', gone.map((p) => p.id));
    }

    return json({ ok: true, added, removed: gone.length });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
