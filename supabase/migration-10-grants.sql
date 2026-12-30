-- Migrarea 10: drepturile lipsă pentru app_settings (setarea „Ore lipite”).
-- Fără ele: „permission denied for table app_settings”, iar setarea nu se citește și nu se salvează.
-- Rulează în Supabase → SQL Editor (o singură dată). Cine poate scrie rămâne limitat de politica de admin.
grant select on public.app_settings to anon, authenticated;
grant insert, update on public.app_settings to authenticated;

-- Tabelul exista dinainte cu value de tip text; create_booking citește value->>'enabled', care cere jsonb.
-- Fără conversie, orice programare făcută de clienți eșuează.
alter table public.app_settings alter column value type jsonb using value::jsonb;
alter table public.app_settings alter column value set default '{}'::jsonb;
