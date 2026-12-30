-- Notificare push către admin când un client anulează o programare.
-- Rulează în Supabase SQL Editor, o singură dată. Nu creează funcții Edge; folosește pg_net (inclus gratuit).

create extension if not exists pg_net;

-- Tokenul de notificări al telefonului admin (un rând per admin)
create table if not exists public.admin_push_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token text not null,
  updated_at timestamptz not null default now()
);

alter table public.admin_push_tokens enable row level security;

drop policy if exists "admin manage own push token" on public.admin_push_tokens;
create policy "admin manage own push token" on public.admin_push_tokens
  for all to authenticated
  using (is_admin() and user_id = auth.uid())
  with check (is_admin() and user_id = auth.uid());

grant select, insert, update, delete on public.admin_push_tokens to authenticated;

-- La anularea de către client: trimite câte o notificare către fiecare telefon de admin
create or replace function public.notify_admin_cancel()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  svc text;
  info text;
begin
  -- doar anularea făcută de client (admin-ul își cunoaște deja anulările)
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' and not is_admin() then
    select name into svc from services where id = new.service_id;
    info := coalesce(new.client_name, 'Client') || ' · ' || coalesce(svc, '') || ' · '
      || to_char(new.starts_at at time zone 'Europe/Bucharest', 'DD.MM HH24:MI');
    for r in select token from admin_push_tokens loop
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
        body := jsonb_build_object(
          'to', r.token,
          'title', 'Programare anulată',
          'body', info,
          'sound', 'default',
          'channelId', 'reminders'
        )
      );
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_cancel_push on public.bookings;
create trigger bookings_cancel_push
  after update of status on public.bookings
  for each row execute function public.notify_admin_cancel();
