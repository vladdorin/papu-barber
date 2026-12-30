-- Lista de așteptare: clientul cu cont se înscrie pentru o zi plină și e anunțat când se eliberează un loc.
-- Și: tokenurile de notificări ale clienților (pentru anunțul de loc liber).
-- Rulează în Supabase SQL Editor, o singură dată. Se poate rula din nou fără probleme.

-- 1) Lista de așteptare: un rând per client și zi
create table if not exists public.waitlist (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  service_id uuid references public.services(id) on delete set null,
  freed_at timestamptz,            -- ultima oară când s-a eliberat un loc în ziua respectivă
  created_at timestamptz not null default now(),
  unique (client_id, day)
);

alter table public.waitlist enable row level security;

drop policy if exists "client own waitlist" on public.waitlist;
create policy "client own waitlist" on public.waitlist
  for all to authenticated
  using (client_id = auth.uid())
  with check (client_id = auth.uid() and day >= (now() at time zone 'Europe/Bucharest')::date);

drop policy if exists "admin read waitlist" on public.waitlist;
create policy "admin read waitlist" on public.waitlist
  for select to authenticated
  using (is_admin());

grant select, insert, update, delete on public.waitlist to authenticated;
grant all on public.waitlist to service_role;

-- 2) Tokenul de notificări al telefonului clientului (un rând per cont)
create table if not exists public.client_push_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token text not null,
  updated_at timestamptz not null default now()
);

alter table public.client_push_tokens enable row level security;

drop policy if exists "client manage own push token" on public.client_push_tokens;
create policy "client manage own push token" on public.client_push_tokens
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.client_push_tokens to authenticated;
grant all on public.client_push_tokens to service_role;

-- 3) La orice anulare (de client sau de Papu): marchează ziua ca „s-a eliberat un loc”
--    și trimite notificare clienților de pe lista de așteptare a zilei respective.
create or replace function public.notify_waitlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  d date;
  r record;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' and new.starts_at > now() then
    d := (new.starts_at at time zone 'Europe/Bucharest')::date;
    update waitlist set freed_at = now()
      where day = d and client_id is distinct from new.client_id;
    for r in
      select t.token
      from waitlist w
      join client_push_tokens t on t.user_id = w.client_id
      where w.day = d and w.client_id is distinct from new.client_id
    loop
      perform net.http_post(
        url := 'https://exp.host/--/api/v2/push/send',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json'),
        body := jsonb_build_object(
          'to', r.token,
          'title', 'S-a eliberat un loc',
          'body', 'Papu are un loc liber pe ' || to_char(d, 'DD.MM.YYYY')
            || ', ora ' || to_char(new.starts_at at time zone 'Europe/Bucharest', 'HH24:MI')
            || '. Intră în aplicație și programează-te.',
          'sound', 'default',
          'channelId', 'reminders'
        )
      );
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_waitlist_push on public.bookings;
create trigger bookings_waitlist_push
  after update of status on public.bookings
  for each row execute function public.notify_waitlist();

-- 4) După ce clientul se programează într-o zi, iese automat de pe lista ei de așteptare.
--    Tot aici se curăță zilele trecute.
create or replace function public.waitlist_after_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.client_id is not null and new.status = 'confirmed' then
    delete from waitlist
      where client_id = new.client_id
        and day = (new.starts_at at time zone 'Europe/Bucharest')::date;
  end if;
  delete from waitlist where day < (now() at time zone 'Europe/Bucharest')::date;
  return new;
end;
$$;

drop trigger if exists bookings_waitlist_cleanup on public.bookings;
create trigger bookings_waitlist_cleanup
  after insert on public.bookings
  for each row execute function public.waitlist_after_booking();
