-- Migrarea 11: drepturile rolului de server (service_role) pe tabelele din public.
-- Funcțiile de pe server (calendar-sync, arcade-verify, instagram-sync) folosesc acest rol.
-- Fără drepturi: „permission denied for table bookings”, iar programările nu ajung în Google Calendar.
-- În proiectele Supabase obișnuite, service_role are aceste drepturi implicit; aici lipseau.
-- service_role nu e folosit niciodată în aplicație, doar pe server.
-- Rulează în Supabase → SQL Editor (o singură dată).

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- și pentru tabelele create de acum încolo
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
