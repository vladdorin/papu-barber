-- Migrarea 20: clientul cu cont primește notificare când Papu îi anulează programarea.
-- Rulează tot fișierul în Supabase → SQL Editor. Se poate rula din nou fără probleme.
create or replace function public.notify_client_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; svc text;
begin
  -- doar anulările făcute de Papu, pentru programări viitoare ale altcuiva
  if not is_admin() or new.client_id is null or new.client_id = auth.uid() or new.starts_at <= now() then return new; end if;
  select name into svc from services where id = new.service_id;
  for r in select token from client_push_tokens where user_id = new.client_id loop
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
      body := jsonb_build_object('to', r.token, 'title', 'Programare anulată',
        'body', 'Papu a anulat programarea ' || case when new.for_other then 'pentru ' || new.client_name || ' ' else '' end
          || 'din ' || to_char(new.starts_at at time zone 'Europe/Bucharest', 'DD.MM')
          || ', ora ' || to_char(new.starts_at at time zone 'Europe/Bucharest', 'HH24:MI')
          || coalesce(' (' || svc || ')', '') || '. Alege altă oră în aplicație sau sună la 0745 210 590.',
        'sound', 'default', 'channelId', 'reminders',
        'data', jsonb_build_object('type', 'cancelled', 'bookingId', new.id)));
  end loop;
  return new;
end;
$$;
revoke all on function public.notify_client_cancel() from public, anon, authenticated;

-- cererile neaprobate au deja mesajul lor („Programarea nu a fost aprobată”)
drop trigger if exists bookings_client_cancel_push on public.bookings;
create trigger bookings_client_cancel_push
  after update of status on public.bookings
  for each row when (old.status = 'confirmed' and new.status = 'cancelled')
  execute function public.notify_client_cancel();
