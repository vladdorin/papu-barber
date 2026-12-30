-- Programare fără cont (vizitator) sau cu cont, printr-o singură funcție.
-- Rulează în Supabase > SQL Editor. Poți rula de mai multe ori fără efecte secundare.

-- Funcția rulează cu drepturile proprietarului, deci validează ce primește:
-- serviciu activ, date completate, interval în viitor. Suprapunerile le oprește constrângerea de excludere.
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

  -- Dacă clientul e conectat, programarea se leagă de contul lui (apare în istoric)
  insert into bookings (service_id, starts_at, ends_at, client_name, client_phone, client_id, status)
  values (p_service, p_starts, p_ends, trim(p_name), trim(p_phone), auth.uid(), 'confirmed')
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function create_booking(uuid, timestamptz, timestamptz, text, text) from public;
grant execute on function create_booking(uuid, timestamptz, timestamptz, text, text) to anon, authenticated;
