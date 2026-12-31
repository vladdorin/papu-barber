-- Migrarea 18: clientul își poate șterge singur contul din aplicație (cerut de App Store și Google Play).
-- Rulează tot fișierul în Supabase → SQL Editor. Se poate rula din nou fără probleme.
--
-- Ce se întâmplă la ștergere:
--   • programările viitoare se anulează (Papu primește notificarea obișnuită, iar ora se eliberează)
--   • programările trecute rămân în agendă fără nume și telefon, ca statistica lui Papu să fie corectă
--   • contul, profilul, lista de așteptare, adresele de notificări, porecla și scorurile din Arcade se șterg definitiv
-- p_confirm = false: doar verifică dacă funcția există și dacă acest cont poate fi șters. Nu schimbă nimic.
create or replace function public.delete_my_account(p_confirm boolean default false)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Nu ești conectat.';
  end if;
  if is_admin() then
    raise exception 'Contul de admin nu se poate șterge din aplicație.';
  end if;
  if not p_confirm then
    return true;
  end if;

  update bookings set status = 'cancelled'
    where client_id = uid and status in ('confirmed', 'pending') and starts_at > now();
  update bookings set client_name = 'Cont șters', client_phone = '' where client_id = uid;
  delete from auth.users where id = uid; -- restul tabelelor se curăță prin „on delete cascade”
  return true;
end;
$$;
revoke all on function public.delete_my_account(boolean) from public, anon;
grant execute on function public.delete_my_account(boolean) to authenticated;

notify pgrst, 'reload schema';
