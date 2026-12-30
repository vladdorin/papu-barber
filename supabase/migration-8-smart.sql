-- Migrarea 8: setări generale + Smart Scheduling
-- Rulează tot fișierul în Supabase → SQL Editor (o singură dată).

-- 1. Setări (cheie → valoare JSON). Oricine le poate citi, doar adminul le schimbă.
create table if not exists app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb
);

alter table app_settings enable row level security;
grant select on app_settings to anon, authenticated;
grant insert, update on app_settings to authenticated;

drop policy if exists "settings read" on app_settings;
create policy "settings read" on app_settings for select using (true);

drop policy if exists "settings admin write" on app_settings;
create policy "settings admin write" on app_settings for all using (is_admin()) with check (is_admin());

insert into app_settings (key, value)
values ('smart_scheduling', '{"enabled": false}')
on conflict (key) do nothing;

-- 2. create_booking, cu verificarea „fără fragmente de timp mort” când smart e pornit.
-- Regula: între programarea anterioară și cea nouă, și între cea nouă și cea următoare,
-- golul trebuie să fie 0 sau cel puțin durata celui mai scurt serviciu activ.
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
  if p_ends <= p_starts then
    raise exception 'Interval invalid.';
  end if;
  if not exists (select 1 from services s where s.id = p_service and s.active) then
    raise exception 'Serviciul nu este disponibil.';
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
