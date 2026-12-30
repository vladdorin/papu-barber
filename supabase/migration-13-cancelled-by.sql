-- De unde a fost anulată programarea: 'client' (din „Contul meu”) sau 'admin' (din tabul Admin).
-- În Admin apar doar anulările din „Contul meu” (chiar dacă le face Papu din contul lui de client);
-- cele anulate din tabul Admin dispar din listă.
-- Rulează în Supabase SQL Editor, o singură dată. Se poate rula din nou fără probleme.

alter table public.bookings add column if not exists cancelled_by text
  check (cancelled_by in ('client', 'admin'));

-- Aplicația trimite valoarea la anulare. Dacă lipsește: un client obișnuit = 'client', admin = 'admin'.
create or replace function public.set_cancelled_by()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    -- un client care nu e admin nu poate marca anularea drept „din admin”
    if new.cancelled_by is null or not is_admin() then
      new.cancelled_by := case when is_admin() then 'admin' else 'client' end;
    end if;
  elsif new.status = 'confirmed' then
    new.cancelled_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_set_cancelled_by on public.bookings;
create trigger bookings_set_cancelled_by
  before update of status on public.bookings
  for each row execute function public.set_cancelled_by();

-- Anulările de azi încolo, făcute înainte de această migrare: cele din conturi (client_id completat)
-- au fost făcute din „Contul meu”, deci rămân vizibile în Admin.
update public.bookings
  set cancelled_by = 'client'
  where status = 'cancelled'
    and cancelled_by is null
    and client_id is not null
    and starts_at >= date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest';
