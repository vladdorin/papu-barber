-- Migrarea 16: până când pot programa clienții (Admin → Program → „Programări în avans”):
-- câteva săptămâni în avans sau până la o dată aleasă. Setarea: {"weeks": 2} sau {"until": "2027-01-20"}.
-- Rulează tot fișierul în Supabase → SQL Editor. Se poate rula din nou fără probleme.
-- Fără ea, aplicația merge, dar clienții nu pot citi setarea (deci nu se aplică limita).

-- 1) Publicul citește setarea „programare inteligentă” și limita de săptămâni. Restul cheilor
--    (ex. ig_token) rămân vizibile doar pentru admin și pentru funcțiile de pe server.
drop policy if exists "settings read" on public.app_settings;
create policy "settings read" on public.app_settings
  for select
  using (key in ('smart_scheduling', 'booking_horizon') or is_admin());

insert into app_settings (key, value)
values ('booking_horizon', '{"weeks": null, "until": null}')
on conflict (key) do nothing;

-- 2) create_booking: aceleași reguli ca în migrarea 14 + limita de programări în avans (în ora României)
create or replace function create_booking(
  p_service uuid,
  p_starts timestamptz,
  p_ends timestamptz,
  p_name text,
  p_phone text
) returns uuid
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

  -- limita de programări în avans aleasă de Papu (Admin → Program). Fără setare = fără limită.
  -- „until” = până la data aleasă, inclusiv; după ce data trece, limita nu se mai aplică (ca în aplicație).
  -- „weeks” = săptămâni în avans, cu azi inclus (2 săptămâni = azi + 13 zile).
  select nullif(value->>'weeks', '')::int, nullif(value->>'until', '')::date
    into max_weeks, until_day
    from app_settings where key = 'booking_horizon';
  today_ro := (now() at time zone 'Europe/Bucharest')::date;
  if until_day is not null and until_day >= today_ro then
    last_day := until_day;
  elsif coalesce(max_weeks, 0) > 0 then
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
      or (next_start is not null and extract(epoch from (next_start - p_ends)) / 60 between 0.001 and min_min - 0.001)
    ) then
      raise exception 'Ora aleasă lasă un interval liber prea mic. Alege altă oră.';
    end if;
  end if;

  -- Dacă clientul e conectat, programarea se leagă de contul lui (apare în istoric)
  insert into bookings (service_id, starts_at, ends_at, client_name, client_phone, client_id, status)
  values (p_service, p_starts, p_ends, trim(p_name), trim(p_phone), auth.uid(), 'confirmed')
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function create_booking(uuid, timestamptz, timestamptz, text, text) from public;
grant execute on function create_booking(uuid, timestamptz, timestamptz, text, text) to anon, authenticated;
