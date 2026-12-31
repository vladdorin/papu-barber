-- Migrarea 17: reguli anti-spam cu aprobare, limita standard de 2 săptămâni, poze la servicii.
-- Rulează tot fișierul în Supabase → SQL Editor. Se poate rula din nou fără probleme.
--
-- Reguli (după cont sau după numărul de telefon; programările anulate nu se numără):
--   • cel mult 2 programări pe aceeași zi; a 3-a așteaptă aprobarea lui Papu
--   • cel mult 4 programări pe aceeași săptămână (luni–duminică); a 5-a așteaptă aprobarea
--   • cel mult 3 cereri în așteptare de persoană
-- O cerere în așteptare NU ține ora ocupată: altfel cineva ar putea bloca agenda doar cu cereri.

-- 1) Starea „pending” (așteaptă aprobarea) și motivul
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.bookings'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%' and pg_get_constraintdef(oid) ilike '%confirmed%'
  loop
    execute format('alter table public.bookings drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.bookings add constraint bookings_status_check check (status in ('pending', 'confirmed', 'cancelled'));
alter table public.bookings add column if not exists approval_reason text check (approval_reason in ('day', 'week'));

-- 2) Clienții programează doar prin funcțiile de mai jos (inserarea directă ar ocoli regulile).
--    Papu adaugă manual prin regula „admin insert bookings” (migrarea 9), care rămâne.
drop policy if exists "client books own" on public.bookings;
drop policy if exists "anyone can book" on public.bookings;

-- 3) Limita standard: 2 săptămâni, dacă Papu nu a ales altceva
insert into app_settings (key, value) values ('booking_horizon', '{"weeks": 2, "until": null}')
on conflict (key) do nothing;
update app_settings set value = '{"weeks": 2, "until": null}'
  where key = 'booking_horizon' and value->>'weeks' is null and value->>'until' is null;

-- 4) Programarea: regulile din migrarea 16 + limitele anti-spam.
--    Funcție internă: aplicația apelează request_booking (nouă) sau create_booking (versiunile vechi).
create or replace function book_internal(
  p_service uuid,
  p_starts timestamptz,
  p_ends timestamptz,
  p_name text,
  p_phone text,
  p_allow_pending boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  smart_on boolean;
  min_min int;
  prev_end timestamptz;
  next_start timestamptz;
  dur int;
  d date;
  ls time;
  le time;
  o time;
  c time;
  is_closed boolean;
  found_hours boolean := false;
  max_weeks int;
  until_day date;
  today_ro date;
  last_day date;
  uid uuid := auth.uid();
  phone_key text;
  week_from timestamptz;
  week_to timestamptz;
  n_day int;
  n_week int;
  n_pending int;
  reason text;
begin
  if p_name is null or length(trim(p_name)) < 2 then
    raise exception 'Completează numele.';
  end if;
  if p_phone is null or length(regexp_replace(p_phone, '\D', '', 'g')) < 6 then
    raise exception 'Telefonul nu este valid.';
  end if;
  if p_starts <= now() then
    raise exception 'Nu poți programa într-un interval din trecut.';
  end if;
  if p_starts > now() + interval '100 days' then
    raise exception 'Poți programa cel mult 3 luni în avans.';
  end if;

  select duration_min into dur from services s where s.id = p_service and s.active;
  if dur is null then
    raise exception 'Serviciul nu este disponibil.';
  end if;
  if p_ends <> p_starts + make_interval(mins => dur) then
    raise exception 'Interval invalid.';
  end if;

  -- ziua și orele în fusul orar al salonului
  d  := (p_starts at time zone 'Europe/Bucharest')::date;
  ls := (p_starts at time zone 'Europe/Bucharest')::time;
  le := (p_ends at time zone 'Europe/Bucharest')::time;
  if (p_ends at time zone 'Europe/Bucharest')::date <> d then
    raise exception 'Ora aleasă depășește programul.';
  end if;

  -- limita de programări în avans aleasă de Papu (Admin → Program):
  -- „until” = până la data aleasă, inclusiv; „weeks” = săptămâni în avans, cu azi inclus; weeks 0 = fără limită.
  -- Nesetat, sau după ce data aleasă a trecut: limita standard, 2 săptămâni.
  select nullif(value->>'weeks', '')::int, nullif(value->>'until', '')::date
    into max_weeks, until_day
    from app_settings where key = 'booking_horizon';
  today_ro := (now() at time zone 'Europe/Bucharest')::date;
  if until_day is not null and until_day >= today_ro then
    last_day := until_day;
  elsif max_weeks is null then
    last_day := today_ro + 13;
  elsif max_weeks > 0 then
    last_day := today_ro + max_weeks * 7 - 1;
  end if;
  if last_day is not null and d > last_day then
    raise exception 'Programările sunt deschise doar până pe %.', to_char(last_day, 'DD.MM.YYYY');
  end if;

  if exists (select 1 from blocked_dates where day = d) then
    raise exception 'Ziua aleasă nu este disponibilă.';
  end if;

  -- programul zilei: excepția planificată are prioritate față de programul săptămânal
  select open_time, close_time, closed, true into o, c, is_closed, found_hours from day_hours where day = d;
  if not coalesce(found_hours, false) then
    select open_time, close_time, closed into o, c, is_closed from weekly_hours where weekday = extract(dow from d)::int;
  end if;
  if coalesce(is_closed, true) or o is null or c is null or ls < o or le > c then
    raise exception 'Ora aleasă este în afara programului.';
  end if;

  select coalesce((value->>'enabled')::boolean, false) into smart_on
  from app_settings where key = 'smart_scheduling';

  if coalesce(smart_on, false) then
    select min(duration_min) into min_min from services where active;
    select max(ends_at) into prev_end from bookings
      where status = 'confirmed' and ends_at <= p_starts;
    select min(starts_at) into next_start from bookings
      where status = 'confirmed' and starts_at >= p_ends;

    if min_min is not null and (
         (prev_end is not null and extract(epoch from (p_starts - prev_end)) / 60 between 0.001 and min_min - 0.001)
      -- lipită de programarea dinainte: e cea mai bună așezare posibilă, chiar dacă rămân câteva minute după ea
      or (prev_end is distinct from p_starts
          and next_start is not null and extract(epoch from (next_start - p_ends)) / 60 between 0.001 and min_min - 0.001)
    ) then
      raise exception 'Ora aleasă lasă un interval liber prea mic. Alege altă oră.';
    end if;
  end if;

  -- limitele anti-spam (Papu nu are limite). Lacătul oprește două cereri simultane să treacă amândouă.
  if not is_admin() then
    perform pg_advisory_xact_lock(hashtext('papu_booking_limits'));
    phone_key := right(regexp_replace(p_phone, '\D', '', 'g'), 9);
    week_from := date_trunc('week', d::timestamp) at time zone 'Europe/Bucharest';
    week_to := (date_trunc('week', d::timestamp) + interval '7 days') at time zone 'Europe/Bucharest';
    select count(*) filter (where (b.starts_at at time zone 'Europe/Bucharest')::date = d), count(*)
      into n_day, n_week
      from bookings b
      where b.status in ('confirmed', 'pending')
        and b.starts_at >= week_from and b.starts_at < week_to
        and (b.client_id = uid or right(regexp_replace(b.client_phone, '\D', '', 'g'), 9) = phone_key);
    if n_day >= 2 then
      reason := 'day';
    elsif n_week >= 4 then
      reason := 'week';
    end if;
  end if;

  if reason is not null then
    if not p_allow_pending then
      raise exception 'Ai deja % programări %. Pentru încă una, sună-l pe Papu.',
        case reason when 'day' then n_day else n_week end,
        case reason when 'day' then 'în ziua aceasta' else 'în săptămâna aceasta' end;
    end if;
    if exists (
      select 1 from bookings b where b.status = 'confirmed' and b.starts_at < p_ends and b.ends_at > p_starts
    ) then
      raise exception 'Slotul nu mai este liber.' using errcode = '23P01';
    end if;
    select count(*) into n_pending from bookings b
      where b.status = 'pending' and b.starts_at > now()
        and (b.client_id = uid or right(regexp_replace(b.client_phone, '\D', '', 'g'), 9) = phone_key);
    if n_pending >= 3 then
      raise exception 'Ai deja 3 cereri care așteaptă aprobarea lui Papu.';
    end if;
  end if;

  -- Dacă clientul e conectat, programarea se leagă de contul lui (apare în istoric)
  insert into bookings (service_id, starts_at, ends_at, client_name, client_phone, client_id, status, approval_reason)
  values (p_service, p_starts, p_ends, trim(p_name), trim(p_phone), uid,
          case when reason is null then 'confirmed' else 'pending' end, reason)
  returning id into new_id;

  return jsonb_build_object('id', new_id, 'status', case when reason is null then 'confirmed' else 'pending' end, 'reason', reason);
end;
$$;
revoke all on function book_internal(uuid, timestamptz, timestamptz, text, text, boolean) from public, anon, authenticated;

-- Aplicația nouă: întoarce și starea, ca să știe clientul dacă așteaptă aprobare
create or replace function request_booking(
  p_service uuid, p_starts timestamptz, p_ends timestamptz, p_name text, p_phone text
) returns jsonb
language sql security definer set search_path = public as $$
  select book_internal(p_service, p_starts, p_ends, p_name, p_phone, true);
$$;
revoke all on function request_booking(uuid, timestamptz, timestamptz, text, text) from public;
grant execute on function request_booking(uuid, timestamptz, timestamptz, text, text) to anon, authenticated;

-- Versiunile vechi ale aplicației nu știu de „pending” și ar afișa „confirmat”: peste limită primesc un mesaj clar
create or replace function create_booking(
  p_service uuid, p_starts timestamptz, p_ends timestamptz, p_name text, p_phone text
) returns uuid
language sql security definer set search_path = public as $$
  select (book_internal(p_service, p_starts, p_ends, p_name, p_phone, false)->>'id')::uuid;
$$;
revoke all on function create_booking(uuid, timestamptz, timestamptz, text, text) from public;
grant execute on function create_booking(uuid, timestamptz, timestamptz, text, text) to anon, authenticated;

-- 5) Notificări: Papu află de o cerere nouă; clientul cu cont află răspunsul
create or replace function public.notify_booking_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  svc text;
  ttl text;
  info text;
begin
  select name into svc from services where id = new.service_id;
  info := coalesce(svc, '') || ' · ' || to_char(new.starts_at at time zone 'Europe/Bucharest', 'DD.MM HH24:MI');

  if tg_op = 'INSERT' then
    if new.status <> 'pending' then return new; end if;
    for r in select token from admin_push_tokens loop
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
        body := jsonb_build_object('to', r.token, 'title', 'Programare de aprobat',
          'body', new.client_name || ' · ' || info, 'sound', 'default', 'channelId', 'reminders'));
    end loop;
    return new;
  end if;

  if old.status <> 'pending' or new.status = 'pending' or new.client_id is null then return new; end if;
  if new.status = 'confirmed' then
    ttl := 'Programare aprobată';
    delete from waitlist where client_id = new.client_id and day = (new.starts_at at time zone 'Europe/Bucharest')::date;
  elsif is_admin() then
    ttl := 'Programarea nu a fost aprobată';
  else
    return new; -- și-a retras singur cererea
  end if;
  for r in select token from client_push_tokens where user_id = new.client_id loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
      body := jsonb_build_object('to', r.token, 'title', ttl, 'body', info, 'sound', 'default', 'channelId', 'reminders'));
  end loop;
  return new;
end;
$$;

drop trigger if exists bookings_approval_new on public.bookings;
create trigger bookings_approval_new
  after insert on public.bookings
  for each row execute function public.notify_booking_approval();
drop trigger if exists bookings_approval_answer on public.bookings;
create trigger bookings_approval_answer
  after update of status on public.bookings
  for each row execute function public.notify_booking_approval();

-- 6) O cerere respinsă sau retrasă nu ținea ora ocupată, deci nu anunțăm „s-a eliberat un loc”
--    și nici „Programare anulată”: cele două notificări pornesc doar de la programări confirmate.
drop trigger if exists bookings_waitlist_push on public.bookings;
create trigger bookings_waitlist_push
  after update of status on public.bookings
  for each row when (old.status = 'confirmed') execute function public.notify_waitlist();
drop trigger if exists bookings_cancel_push on public.bookings;
create trigger bookings_cancel_push
  after update of status on public.bookings
  for each row when (old.status = 'confirmed') execute function public.notify_admin_cancel();

-- 7) Pozele serviciilor, puse de Papu din Admin → Prețuri. Le vede oricine, le schimbă doar adminul.
alter table public.services add column if not exists photo_url text;
insert into storage.buckets (id, name, public) values ('services', 'services', true)
on conflict (id) do nothing;
drop policy if exists "admin manage service photos" on storage.objects;
create policy "admin manage service photos" on storage.objects
  for all to authenticated
  using (bucket_id = 'services' and public.is_admin())
  with check (bucket_id = 'services' and public.is_admin());

notify pgrst, 'reload schema';
