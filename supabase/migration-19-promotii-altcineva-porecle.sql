-- Migrarea 19: promoții făcute de Papu, programări pentru altcineva, porecle curate în Arcade.
-- Rulează tot fișierul în Supabase → SQL Editor. Se poate rula din nou fără probleme.

-- ═══ 1) PROGRAMARE PENTRU ALTCINEVA ═══════════════════════════════════════
-- for_other = programarea e făcută din contul meu, dar vine altă persoană (ex. copilul)
alter table public.bookings add column if not exists for_other boolean not null default false;

-- ═══ 2) PROMOȚII ══════════════════════════════════════════════════════════
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  -- all = toți clienții; birthday = de ziua clientului; new = la prima programare; one = un singur client
  audience text not null check (audience in ('all', 'birthday', 'new', 'one')),
  client_id uuid references auth.users(id) on delete cascade,
  client_name text,
  kind text not null check (kind in ('percent', 'amount', 'gift')),
  value numeric(8,2),
  gift text,
  service_ids uuid[],                                  -- null = toate serviciile
  from_day date not null default (now() at time zone 'Europe/Bucharest')::date,
  to_day date,                                         -- null = până o oprește Papu
  bday_before int not null default 0 check (bday_before between 0 and 31),
  bday_after int not null default 0 check (bday_after between 0 and 31),
  notify_before int not null default 7 check (notify_before between 0 and 14),
  weekdays int[],                                      -- 0 = duminică … 6 = sâmbătă; null = orice zi
  hour_from time,
  hour_to time,
  once boolean not null default false,                 -- o singură dată de client
  message text not null check (length(message) between 3 and 180),
  active boolean not null default true,
  announced_at timestamptz,
  created_at timestamptz not null default now(),
  constraint promo_reward check (
       (kind = 'percent' and value is not null and value > 0 and value <= 100)
    or (kind = 'amount' and value is not null and value > 0)
    or (kind = 'gift' and gift is not null and length(trim(gift)) between 2 and 60)),
  constraint promo_days check (to_day is null or to_day >= from_day),
  constraint promo_hours check (hour_from is null or hour_to is null or hour_to > hour_from),
  constraint promo_one check (audience <> 'one' or client_id is not null)
);
alter table public.promotions enable row level security;
drop policy if exists "admin manage promotions" on public.promotions;
create policy "admin manage promotions" on public.promotions
  for all to authenticated using (is_admin()) with check (is_admin());
revoke all on public.promotions from anon;
grant select, insert, update, delete on public.promotions to authenticated;
grant all on public.promotions to service_role;

-- anunțurile de ziua de naștere deja trimise, ca nimeni să nu-l primească de două ori
create table if not exists public.promo_sends (
  promo_id uuid not null references public.promotions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (promo_id, user_id, sent_at)
);
alter table public.promo_sends enable row level security; -- fără politici: doar funcțiile de aici
revoke all on public.promo_sends from anon, authenticated;

-- ce promoții s-au aplicat și prețul rezultat, fixate la programare
alter table public.bookings add column if not exists promo_ids uuid[];
alter table public.bookings add column if not exists promo_label text;
alter table public.bookings add column if not exists price_ron numeric(8,2);

create or replace function public.promo_label(p_kind text, p_value numeric, p_gift text) returns text
language sql immutable set search_path = public as $$
  select case p_kind
    when 'percent' then trim_scale(p_value)::text || '% reducere'
    when 'amount' then trim_scale(p_value)::text || ' lei reducere'
    else 'Gratis: ' || trim(p_gift) end;
$$;

-- ziua de naștere într-un an anume (29 februarie devine 28 în anii obișnuiți)
create or replace function public.birthday_in(p_birth date, p_year int) returns date
language sql immutable set search_path = public as $$
  select (p_birth + make_interval(years => p_year - extract(year from p_birth)::int))::date;
$$;

-- Promoțiile unui client (null = vizitator), cu zilele concrete în care i se aplică.
-- Singura sursă a regulilor: și aplicația, și calculul prețului pornesc de aici.
create or replace function public.client_promotions(p_client uuid)
returns table (id uuid, audience text, kind text, value numeric, gift text, label text, message text, service_ids uuid[],
               weekdays int[], hour_from time, hour_to time, from_day date, to_day date)
language sql stable security definer set search_path = public as $$
  with t as (select (now() at time zone 'Europe/Bucharest')::date as today),
  me as (
    select birth_date, right(regexp_replace(phone, '\D', '', 'g'), 9) as phone_key from profiles where profiles.id = p_client
  ),
  w as (
    select p.*, p.from_day as f, p.to_day as u
      from promotions p, t
     where p.active and p.audience <> 'birthday' and (p.to_day is null or p.to_day >= t.today)
    union all
    select p.*, b.d - p.bday_before, b.d + p.bday_after
      from promotions p, t, me, generate_series(-1, 1) y,
           lateral (select birthday_in(me.birth_date, extract(year from t.today)::int + y) as d) b
     where p.active and p.audience = 'birthday' and me.birth_date is not null
       and b.d + p.bday_after >= t.today and b.d - p.bday_before <= t.today + 100
  )
  select w.id, w.audience, w.kind, w.value, w.gift, promo_label(w.kind, w.value, w.gift), w.message, w.service_ids,
         w.weekdays, w.hour_from, w.hour_to, w.f, w.u
    from w
   where case w.audience
     when 'one' then w.client_id = p_client
     when 'new' then p_client is not null and not exists (
       select 1 from bookings b where b.status <> 'cancelled' and not b.for_other
         and (b.client_id = p_client
              or (length((select phone_key from me)) = 9
                  and right(regexp_replace(b.client_phone, '\D', '', 'g'), 9) = (select phone_key from me))))
     -- cel mult una pe an, chiar dacă cineva își schimbă data nașterii din cont
     when 'birthday' then not exists (
       select 1 from bookings b join promotions q on q.id = any (b.promo_ids) and q.audience = 'birthday'
        where b.client_id = p_client and b.status <> 'cancelled'
          and (b.starts_at at time zone 'Europe/Bucharest')::date between w.f - 300 and w.u + 300)
     else true end
     and (not w.once or (p_client is not null and not exists (
       select 1 from bookings b where b.client_id = p_client and b.status <> 'cancelled' and w.id = any (b.promo_ids))));
$$;
revoke all on function public.client_promotions(uuid) from public, anon, authenticated;

-- Ce vede aplicația: promoțiile mele (sau cele deschise tuturor, fără cont)
create or replace function public.my_promotions()
returns table (id uuid, audience text, kind text, value numeric, gift text, label text, message text, service_ids uuid[],
               weekdays int[], hour_from time, hour_to time, from_day date, to_day date)
language sql stable security definer set search_path = public as $$
  select * from client_promotions(auth.uid());
$$;
revoke all on function public.my_promotions() from public;
grant execute on function public.my_promotions() to anon, authenticated;

-- La fiecare programare nouă: se aplică cea mai mare reducere (nu se adună), plus cadourile valabile.
create or replace function public.apply_promotions() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  d date := (new.starts_at at time zone 'Europe/Bucharest')::date;
  tm time := (new.starts_at at time zone 'Europe/Bucharest')::time;
  base numeric;
  best record;
  gifts record;
begin
  new.promo_ids := null; new.promo_label := null; new.price_ron := null;
  if coalesce(current_setting('papu.for_other', true), '') = '1' then
    new.for_other := true;
  elsif new.client_id is distinct from auth.uid() and new.client_id is not null then
    -- adăugată de Papu în contul cuiva: alt prenume = vine altă persoană (ex. copilul)
    new.for_other := coalesce((select length(trim(first_name)) > 0
        and position(lower(trim(first_name)) in lower(new.client_name)) = 0 from profiles where id = new.client_id), false);
  end if;
  select price_ron into base from services where id = new.service_id;
  -- o problemă la promoții nu are voie să blocheze programarea
  begin
    with ok as (
      -- reducerile personale sunt ale titularului: pentru altcineva rămân doar cele deschise tuturor
      select c.* from client_promotions(case when new.for_other then null else new.client_id end) c
       where d >= c.from_day and (c.to_day is null or d <= c.to_day)
         and (c.service_ids is null or new.service_id = any (c.service_ids))
         and (c.weekdays is null or extract(dow from d)::int = any (c.weekdays))
         and (c.hour_from is null or tm >= c.hour_from)
         and (c.hour_to is null or tm < c.hour_to)
    )
    select o.id, o.label, greatest(0, round(case o.kind when 'percent' then base * (100 - o.value) / 100 else base - o.value end)) as price
      into best from ok o where o.kind <> 'gift' order by 3, o.id limit 1;
    if best.id is not null and best.price < base then
      new.promo_ids := array[best.id]; new.promo_label := best.label; new.price_ron := best.price;
    end if;
    select array_agg(c.id order by c.id) as ids, string_agg(c.label, ' + ' order by c.id) as label into gifts
      from client_promotions(case when new.for_other then null else new.client_id end) c
     where c.kind = 'gift' and d >= c.from_day and (c.to_day is null or d <= c.to_day)
       and (c.service_ids is null or new.service_id = any (c.service_ids))
       and (c.weekdays is null or extract(dow from d)::int = any (c.weekdays))
       and (c.hour_from is null or tm >= c.hour_from)
       and (c.hour_to is null or tm < c.hour_to);
    if gifts.ids is not null then
      new.promo_ids := coalesce(new.promo_ids, '{}') || gifts.ids;
      new.promo_label := concat_ws(' + ', new.promo_label, gifts.label);
      new.price_ron := coalesce(new.price_ron, base);
    end if;
  exception when others then
    raise warning 'Promoții: %', sqlerrm;
    new.promo_ids := null; new.promo_label := null; new.price_ron := null;
  end;
  return new;
end;
$$;
revoke all on function public.apply_promotions() from public, anon, authenticated;
drop trigger if exists bookings_promotions on public.bookings;
create trigger bookings_promotions before insert on public.bookings
  for each row execute function public.apply_promotions();

-- Programare din cont pentru altă persoană: aceleași reguli și limite ca request_booking
create or replace function public.request_booking_for(
  p_service uuid, p_starts timestamptz, p_ends timestamptz, p_name text, p_phone text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null then
    raise exception 'Intră în cont ca să programezi pe altcineva.';
  end if;
  perform set_config('papu.for_other', '1', true);
  res := book_internal(p_service, p_starts, p_ends, p_name, p_phone, true);
  perform set_config('papu.for_other', '', true);
  return res;
end;
$$;
revoke all on function public.request_booking_for(uuid, timestamptz, timestamptz, text, text) from public, anon;
grant execute on function public.request_booking_for(uuid, timestamptz, timestamptz, text, text) to authenticated;

-- ── Notificările cu oferte: doar clienții care au bifat că vor oferte și au notificările pornite ──
create or replace function public.promo_targets(p_audience text, p_client uuid)
returns table (user_id uuid, token text)
language sql stable security definer set search_path = public as $$
  select t.user_id, t.token
    from client_push_tokens t join profiles p on p.id = t.user_id
   where p.marketing_consent
     -- sub 16 ani nu trimitem oferte, chiar dacă bifa e pusă
     and (p.birth_date is null or p.birth_date <= (now() at time zone 'Europe/Bucharest')::date - interval '16 years')
     and case p_audience
       when 'one' then t.user_id = p_client
       when 'birthday' then p.birth_date is not null
       when 'new' then not exists (select 1 from bookings b where b.client_id = t.user_id and b.status <> 'cancelled' and not b.for_other)
       else true end;
$$;
revoke all on function public.promo_targets(text, uuid) from public, anon, authenticated;

create or replace function public.push_batch(p_messages jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare i int := 0; n int := coalesce(jsonb_array_length(p_messages), 0);
begin
  while i < n loop -- Expo acceptă cel mult 100 de mesaje odată
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
      body := (select jsonb_agg(e.v order by e.o) from jsonb_array_elements(p_messages) with ordinality e(v, o) where e.o > i and e.o <= i + 100));
    i := i + 100;
  end loop;
end;
$$;
revoke all on function public.push_batch(jsonb) from public, anon, authenticated;

-- La câți clienți ajunge anunțul; „auto” = trimiterea zilnică de ziua clientului e pornită
create or replace function public.promo_reach(p_audience text, p_client uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare auto boolean := false;
begin
  if not is_admin() then raise exception 'Doar Papu poate vedea asta.' using errcode = '42501'; end if;
  if to_regclass('cron.job') is not null then
    execute $q$ select exists (select 1 from cron.job where jobname = 'papu-birthday-promos' and active) $q$ into auto;
  end if;
  return jsonb_build_object('count', (select count(*) from promo_targets(p_audience, p_client)), 'auto', auto);
end;
$$;
revoke all on function public.promo_reach(text, uuid) from public, anon;
grant execute on function public.promo_reach(text, uuid) to authenticated;

-- Anunță o promoție acum. Întoarce numărul de telefoane. Cel mult o dată la 12 ore pentru aceeași promoție.
create or replace function public.promo_announce(p_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare p promotions; msgs jsonb;
begin
  if not is_admin() then raise exception 'Doar Papu poate trimite oferte.' using errcode = '42501'; end if;
  select * into p from promotions where id = p_id for update;
  if p.id is null or not p.active then raise exception 'Promoția nu e pornită.'; end if;
  if p.audience = 'birthday' then return 0; end if; -- pleacă singură, zilnic
  if p.announced_at > now() - interval '12 hours' then raise exception 'Ai anunțat deja promoția azi. Încearcă mâine.'; end if;
  select jsonb_agg(jsonb_build_object('to', t.token, 'title', 'Ofertă de la Papu', 'body', p.message, 'sound', 'default',
           'channelId', 'reminders', 'data', jsonb_build_object('type', 'promo')))
    into msgs from promo_targets(p.audience, p.client_id) t;
  perform push_batch(msgs);
  update promotions set announced_at = now() where id = p_id;
  return coalesce(jsonb_array_length(msgs), 0);
end;
$$;
revoke all on function public.promo_announce(uuid) from public, anon;
grant execute on function public.promo_announce(uuid) to authenticated;

-- Zilnic: anunțul de ziua de naștere, cu câte zile înainte a ales Papu. Fiecare client îl primește o dată pe an.
create or replace function public.promo_birthday_push() returns int
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Europe/Bucharest')::date;
  r record; msgs jsonb := '[]'; bday date;
begin
  for r in
    select p.id, p.message, p.bday_before, t.user_id, t.token, trim(pr.first_name) as first_name, c.from_day
      from promotions p
      cross join lateral promo_targets('birthday', null) t
      join profiles pr on pr.id = t.user_id
      join lateral client_promotions(t.user_id) c on c.id = p.id
     where p.active and p.audience = 'birthday'
       and today >= c.from_day + p.bday_before - p.notify_before -- c.from_day + bday_before = ziua de naștere
       and not exists (select 1 from promo_sends s where s.promo_id = p.id and s.user_id = t.user_id and s.sent_at > now() - interval '300 days')
  loop
    bday := r.from_day + r.bday_before;
    msgs := msgs || jsonb_build_object('to', r.token,
      'title', case when today = bday then 'La mulți ani' when today < bday then 'Se apropie ziua ta' else 'Cadou de ziua ta' end
               || case when r.first_name <> '' then ', ' || r.first_name else '' end || '!',
      'body', r.message, 'sound', 'default', 'channelId', 'reminders', 'data', jsonb_build_object('type', 'promo'));
    insert into promo_sends (promo_id, user_id) values (r.id, r.user_id);
  end loop;
  perform push_batch(msgs);
  return jsonb_array_length(msgs);
end;
$$;
revoke all on function public.promo_birthday_push() from public, anon, authenticated;

-- în fiecare zi la 08:00 UTC = 10:00 iarna, 11:00 vara
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('papu-birthday-promos', '0 8 * * *', 'select public.promo_birthday_push()');
exception when others then
  raise notice 'pg_cron nu e pornit (%). Pornește-l din Database → Extensions, apoi rulează din nou fișierul.', sqlerrm;
end $$;

-- ═══ 3) PORECLE CURATE ÎN ARCADE ══════════════════════════════════════════
create or replace function public.nickname_ok(p_nick text) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  low text := lower(p_nick);
  leet text := translate(low, '013457$@', 'oieastsa');
  v text; w text;
begin
  -- variante: așa cum e, cu cifre în loc de litere, fără litere repetate, fără _ și cifre
  foreach v in array array[low, leet, regexp_replace(leet, '(.)\1+', '\1', 'g')] loop
    if regexp_replace(v, '[_0-9]', '', 'g') ~ '(muie|pizd|curva|curve|labagi|bulangi|poponar|fututi|futemi|futema|sugep|sugip|pulamea|pulata|pulamare|nigger|nigga|hitler|fuck|bitch|whore|faggot|asshole|pedofil|jidan)' then
      return false;
    end if;
    -- cuvinte scurte: doar întregi, altfel ar pica „popular” sau „curcan”
    foreach w in array regexp_split_to_array(v, '[_0-9]+') loop
      if w in ('pula', 'pule', 'pulii', 'cur', 'curu', 'curul', 'cacat', 'fut', 'fute', 'futu', 'coaie', 'laba', 'sex', 'porn', 'porno', 'dick', 'cock', 'pussy', 'pusy', 'cunt', 'shit', 'nazi', 'rape', 'cioroi', 'bozgor') then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

alter table public.arcade_players add column if not exists blocked boolean not null default false;
alter table public.arcade_players add column if not exists hidden_nick text; -- porecla ascunsă de Papu: jucătorul trebuie să aleagă alta

create or replace function public.arcade_check_player() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.blocked then
    if new.opt_in and tg_op = 'UPDATE' and old.blocked then
      raise exception 'Contul tău nu mai poate apărea în clasament.' using errcode = '22023';
    end if;
    new.opt_in := false;
  end if;
  if new.opt_in and (not nickname_ok(new.nickname) or lower(new.nickname) = lower(new.hidden_nick)) then
    raise exception 'Porecla asta nu e potrivită. Alege alta.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.arcade_check_player() from public, anon, authenticated;
-- poreclele nepotrivite de dinainte ies din clasament
update public.arcade_players set opt_in = false where opt_in and not nickname_ok(nickname);
drop trigger if exists arcade_players_check on public.arcade_players;
create trigger arcade_players_check before insert or update on public.arcade_players
  for each row execute function public.arcade_check_player();

create table if not exists public.arcade_reports (
  reporter uuid not null references auth.users(id) on delete cascade,
  reported uuid not null references auth.users(id) on delete cascade,
  nickname text not null,
  created_at timestamptz not null default now(),
  primary key (reporter, reported, nickname)
);
alter table public.arcade_reports enable row level security; -- fără politici: doar prin funcții
revoke all on public.arcade_reports from anon, authenticated;

create or replace function public.arcade_report(p_nickname text) returns void
language plpgsql security definer set search_path = public as $$
declare who arcade_players; added int; r record;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii conectat.' using errcode = '42501'; end if;
  select * into who from arcade_players where lower(nickname) = lower(p_nickname) and opt_in;
  if who.user_id is null or who.user_id = auth.uid() then return; end if;
  if (select count(*) from arcade_reports where reporter = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Ai trimis prea multe raportări azi.';
  end if;
  insert into arcade_reports (reporter, reported, nickname) values (auth.uid(), who.user_id, who.nickname) on conflict do nothing;
  get diagnostics added = row_count;
  -- Papu e anunțat o singură dată pentru aceeași poreclă
  if added = 1 and (select count(*) from arcade_reports where reported = who.user_id and nickname = who.nickname) = 1 then
    for r in select token from admin_push_tokens loop
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
        body := jsonb_build_object('to', r.token, 'title', 'Poreclă raportată în Arcade', 'body', who.nickname, 'sound', 'default', 'channelId', 'reminders'));
    end loop;
  end if;
end;
$$;
revoke all on function public.arcade_report(text) from public, anon;
grant execute on function public.arcade_report(text) to authenticated;

create or replace function public.arcade_reported() returns table (user_id uuid, nickname text, reports bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Doar Papu poate vedea raportările.' using errcode = '42501'; end if;
  return query select r.reported, r.nickname, count(*) from arcade_reports r group by 1, 2 order by 3 desc, 2;
end;
$$;
revoke all on function public.arcade_reported() from public, anon;
grant execute on function public.arcade_reported() to authenticated;

-- p_action: 'ok' = porecla rămâne; 'hide' = trebuie să aleagă alta; 'block' = nu mai apare deloc în clasament
create or replace function public.arcade_moderate(p_user uuid, p_nickname text, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Doar Papu poate face asta.' using errcode = '42501'; end if;
  if p_action = 'hide' then
    update arcade_players set opt_in = false, hidden_nick = p_nickname where user_id = p_user and nickname = p_nickname;
  elsif p_action = 'block' then
    update arcade_players set opt_in = false, blocked = true where user_id = p_user;
  elsif p_action <> 'ok' then
    raise exception 'Acțiune necunoscută.';
  end if;
  delete from arcade_reports where reported = p_user and (p_action = 'block' or nickname = p_nickname);
end;
$$;
revoke all on function public.arcade_moderate(uuid, text, text) from public, anon;
grant execute on function public.arcade_moderate(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
