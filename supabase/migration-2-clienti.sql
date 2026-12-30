-- Migrare 2: conturi pentru clienți. Rulează o singură dată în Supabase SQL Editor.

-- Profilul clientului (un rând per utilizator din Auth)
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  phone text not null default '',
  birth_date date,
  marketing_consent boolean not null default false,
  push_token text,
  created_at timestamptz not null default now()
);

alter table profiles enable row level security;
create policy "profile select own or admin" on profiles for select using (id = auth.uid() or is_admin());
create policy "profile insert own" on profiles for insert with check (id = auth.uid());
create policy "profile update own" on profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- Creează automat profilul la înregistrare, din datele trimise la signUp
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, first_name, last_name, phone, birth_date, marketing_consent)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'first_name', ''),
    coalesce(new.raw_user_meta_data->>'last_name', ''),
    coalesce(new.raw_user_meta_data->>'phone', ''),
    nullif(new.raw_user_meta_data->>'birth_date', '')::date,
    coalesce((new.raw_user_meta_data->>'marketing_consent')::boolean, false)
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Fiecare programare aparține unui client
alter table bookings add column if not exists client_id uuid references auth.users(id) on delete set null;

-- Clienții programează și își văd doar propriile programări, și le pot anula
drop policy if exists "anyone can book" on bookings;
create policy "client books own" on bookings for insert to authenticated
  with check (
    status = 'confirmed'
    and client_id = auth.uid()
    and exists (select 1 from services s where s.id = service_id and s.active)
  );
create policy "client reads own bookings" on bookings for select to authenticated
  using (client_id = auth.uid());
create policy "client cancels own booking" on bookings for update to authenticated
  using (client_id = auth.uid())
  with check (client_id = auth.uid() and status = 'cancelled');

revoke insert on bookings from anon;
grant insert on bookings to authenticated;
grant select, insert, update on profiles to authenticated;
