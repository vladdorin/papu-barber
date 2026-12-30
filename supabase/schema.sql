-- Papu Barber: schema pentru Supabase (Postgres)
-- Rulează în SQL Editor, o singură dată.

create extension if not exists btree_gist;

-- Admini (Papu). Se leagă de utilizatorii din Supabase Auth.
create table if not exists admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Servicii și prețuri (editabile doar de admin)
create table if not exists services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  duration_min int not null check (duration_min > 0),
  price_ron numeric(8,2) not null check (price_ron >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Program săptămânal: weekday 0 = duminică ... 6 = sâmbătă (ca în JavaScript)
create table if not exists weekly_hours (
  weekday int primary key check (weekday between 0 and 6),
  open_time time,
  close_time time,
  closed boolean not null default false,
  check (closed or (open_time is not null and close_time is not null and close_time > open_time))
);

-- Zile blocate (concediu, sărbători)
create table if not exists blocked_dates (
  day date primary key,
  reason text
);

-- Programări. Excluderea de suprapuneri previne dublarea sloturilor chiar dacă două persoane apasă simultan.
create table if not exists bookings (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references services(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  client_name text not null,
  client_phone text not null,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  exclude using gist (tstzrange(starts_at, ends_at) with &&) where (status = 'confirmed')
);

-- ID-ul evenimentului din Google Calendar (completat de funcția calendar-sync)
alter table bookings add column if not exists google_event_id text;

-- Funcție de admin
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- Clienții văd doar intervalele ocupate, nu și datele persoanelor care au rezervat
create or replace function booked_ranges(from_ts timestamptz, to_ts timestamptz)
returns table(starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.starts_at, b.ends_at from bookings b
  where b.status = 'confirmed' and b.starts_at < to_ts and b.ends_at > from_ts;
$$;

-- RLS
alter table admins enable row level security;
alter table services enable row level security;
alter table weekly_hours enable row level security;
alter table blocked_dates enable row level security;
alter table bookings enable row level security;

-- Citire publică pentru servicii, program, zile blocate
create policy "public read services" on services for select using (true);
create policy "public read weekly_hours" on weekly_hours for select using (true);
create policy "public read blocked_dates" on blocked_dates for select using (true);

-- Doar adminul scrie
create policy "admin write services" on services for all using (is_admin()) with check (is_admin());
create policy "admin write weekly_hours" on weekly_hours for all using (is_admin()) with check (is_admin());
create policy "admin write blocked_dates" on blocked_dates for all using (is_admin()) with check (is_admin());

-- Adminul vede toate programările
create policy "admin read bookings" on bookings for select using (is_admin());
create policy "admin update bookings" on bookings for update using (is_admin()) with check (is_admin());

-- Oricine poate crea o programare, dar doar pentru un serviciu activ
create policy "anyone can book" on bookings for insert
  with check (
    status = 'confirmed'
    and exists (select 1 from services s where s.id = service_id and s.active)
  );

-- Date inițiale: înlocuiește cu serviciile și prețurile reale ale lui Papu
insert into services (name, duration_min, price_ron) values
  ('Tuns', 30, 50),
  ('Barbă', 20, 30),
  ('Tuns + barbă', 45, 70)
on conflict do nothing;

insert into weekly_hours (weekday, open_time, close_time, closed) values
  (0, null, null, true),
  (1, '10:00', '19:00', false),
  (2, '10:00', '19:00', false),
  (3, '10:00', '19:00', false),
  (4, '10:00', '19:00', false),
  (5, '10:00', '19:00', false),
  (6, '10:00', '15:00', false)
on conflict (weekday) do nothing;

-- Postări Instagram, sincronizate automat de funcția instagram-sync
create table if not exists instagram_posts (
  id text primary key,
  caption text,
  permalink text not null,
  image_path text not null,
  posted_at timestamptz not null,
  synced_at timestamptz not null default now()
);

-- Setări interne (tokenul Instagram). Fără politici RLS: doar funcțiile cu service role le citesc.
create table if not exists app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table instagram_posts enable row level security;
alter table app_settings enable row level security;
create policy "public read instagram_posts" on instagram_posts for select using (true);

-- Bucket public pentru pozele descărcate de pe Instagram
insert into storage.buckets (id, name, public) values ('instagram', 'instagram', true)
on conflict (id) do nothing;

-- Program planificat pe date concrete (excepții față de programul săptămânal)
create table if not exists day_hours (
  day date primary key,
  open_time time,
  close_time time,
  closed boolean not null default false,
  check (closed or (open_time is not null and close_time is not null and close_time > open_time))
);
alter table day_hours enable row level security;
create policy "public read day_hours" on day_hours for select using (true);
create policy "admin write day_hours" on day_hours for all using (is_admin()) with check (is_admin());

-- Permisiuni de tabel (RLS filtrează rândurile, dar rolul trebuie să aibă și GRANT)
grant select on day_hours to anon;
grant select, insert, update, delete on day_hours to authenticated;
grant usage on schema public to anon, authenticated;
grant select on services, weekly_hours, blocked_dates, instagram_posts to anon, authenticated;
grant insert on bookings to anon, authenticated;
grant select, update on bookings to authenticated;
grant select, insert, update, delete on services, weekly_hours, blocked_dates to authenticated;
grant execute on function booked_ranges(timestamptz, timestamptz) to anon, authenticated;
grant execute on function is_admin() to anon, authenticated;

-- După ce creezi contul lui Papu în Supabase Auth, rulează (cu user id-ul lui):
-- insert into admins (user_id) values ('UUID-UL-LUI-PAPU');
