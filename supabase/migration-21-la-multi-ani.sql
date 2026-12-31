-- Migrarea 21: „La mulți ani” în ziua de naștere a clientului, cu oferta de ziua lui dacă Papu a pornit una.
-- Rulează tot fișierul în Supabase → SQL Editor. Se poate rula din nou fără probleme.
--
-- Zilnic, la aceeași oră ca până acum (10:00 iarna, 11:00 vara):
--   • în ziua lui: „La mulți ani” pentru oricine și-a pus data nașterii și are notificările pornite.
--     Oferta se adaugă doar dacă are una valabilă, a acceptat ofertele și are cel puțin 16 ani.
--   • înainte: anunțul „Se apropie ziua ta”, cu câte zile înainte a ales Papu (ca în migrarea 19)

-- cui i s-a trimis urarea și când, ca să o primească o singură dată pe an
create table if not exists public.birthday_greetings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now()
);
alter table public.birthday_greetings enable row level security; -- fără politici: doar funcția de mai jos
revoke all on public.birthday_greetings from anon, authenticated;

create or replace function public.promo_birthday_push() returns int
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Europe/Bucharest')::date;
  r record; o record; msgs jsonb := '[]'; hello text;
begin
  -- 1) chiar în ziua lui
  for r in
    select t.user_id, t.token, trim(p.first_name) as first_name
      from client_push_tokens t join profiles p on p.id = t.user_id
     where p.birth_date is not null and birthday_in(p.birth_date, extract(year from today)::int) = today
       and not exists (select 1 from birthday_greetings g where g.user_id = t.user_id and g.sent_at > now() - interval '300 days')
  loop
    -- oferta: cea valabilă azi, doar pentru cine a acceptat ofertele (regulile sunt în promo_targets)
    select c.id, c.message, c.to_day into o
      from client_promotions(r.user_id) c
     where c.audience = 'birthday' and today between c.from_day and c.to_day
       and exists (select 1 from promo_targets('birthday', null) t where t.user_id = r.user_id)
     order by c.id limit 1;
    hello := case when o.id is null
      then 'Papu îți urează o zi frumoasă și un an cu tunsori reușite. Te așteptăm pe scaun!'
      else 'Papu îți urează o zi frumoasă și ți-a pregătit ceva. ' || trim(o.message) || case when trim(o.message) ~ '[.!?]$' then '' else '.' end
        || case when o.to_day > today then ' Valabil până pe ' || to_char(o.to_day, 'DD.MM') || '.' else ' Valabil doar azi.' end end;
    msgs := msgs || jsonb_build_object('to', r.token,
      'title', 'La mulți ani' || case when r.first_name <> '' then ', ' || r.first_name else '' end || '! 🎂',
      'body', hello, 'sound', 'default', 'channelId', 'reminders', 'data', jsonb_build_object('type', 'birthday'));
    insert into birthday_greetings (user_id) values (r.user_id) on conflict (user_id) do update set sent_at = now();
    if o.id is not null then insert into promo_sends (promo_id, user_id) values (o.id, r.user_id) on conflict do nothing; end if;
  end loop;

  -- 2) înainte de ziua lui (sau după, dacă Papu a pornit oferta mai târziu și încă e valabilă)
  for r in
    select p.id, p.message, t.user_id, t.token, trim(pr.first_name) as first_name, c.from_day + p.bday_before as bday
      from promotions p
      cross join lateral promo_targets('birthday', null) t
      join profiles pr on pr.id = t.user_id
      join lateral client_promotions(t.user_id) c on c.id = p.id
     where p.active and p.audience = 'birthday'
       and today >= c.from_day + p.bday_before - p.notify_before
       and today <> c.from_day + p.bday_before -- ziua însăși e la punctul 1
       and not exists (select 1 from promo_sends s where s.promo_id = p.id and s.user_id = t.user_id and s.sent_at > now() - interval '300 days')
  loop
    msgs := msgs || jsonb_build_object('to', r.token,
      'title', case when today < r.bday then 'Se apropie ziua ta' else 'Cadou de ziua ta' end
               || case when r.first_name <> '' then ', ' || r.first_name else '' end || '!',
      'body', r.message, 'sound', 'default', 'channelId', 'reminders', 'data', jsonb_build_object('type', 'promo'));
    insert into promo_sends (promo_id, user_id) values (r.id, r.user_id) on conflict do nothing;
  end loop;

  perform push_batch(msgs);
  return jsonb_array_length(msgs);
end;
$$;
revoke all on function public.promo_birthday_push() from public, anon, authenticated;
