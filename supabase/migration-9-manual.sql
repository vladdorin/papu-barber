-- Migrarea 9: adminul poate adăuga programări manual (din tab-ul Programări)
-- Rulează în Supabase → SQL Editor (o singură dată).

drop policy if exists "admin insert bookings" on bookings;
create policy "admin insert bookings" on bookings for insert to authenticated
  with check (is_admin());
