-- Papu Arcade: profiluri de clasament, scoruri și clasamente.
-- Rulează o singură dată în Supabase > SQL Editor. Nu modifică programările.
--
-- Principii:
--  * clienții nu scriu direct în tabele: totul trece prin funcții (RPC) cu security definer
--  * participarea e opțională (opt_in); fără opt_in nu apari în clasament
--  * se stochează doar pseudonimul, nu numele, emailul sau telefonul
--  * scorurile au verified = false până le verifică funcția arcade-verify (supabase/functions/arcade-verify)

create extension if not exists pgcrypto;

-- ── Tabele ────────────────────────────────────────────────────────────────

create table if not exists public.arcade_players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  constraint arcade_nickname_format check (nickname ~ '^[A-Za-z0-9_]{3,16}$')
);
create unique index if not exists arcade_players_nickname_uq on public.arcade_players (lower(nickname));

create table if not exists public.arcade_scores (
  id bigserial primary key,
  client_id uuid not null unique,              -- generat pe telefon; blochează trimiterile duble
  user_id uuid not null references auth.users(id) on delete cascade,
  game text not null,
  mode text not null check (mode in ('ranked', 'daily')),
  challenge_date date,
  score int not null check (score between 0 and 1000),
  accuracy int not null check (accuracy between 0 and 100),
  completion int not null check (completion between 0 and 100),
  speed int not null check (speed between 0 and 100),
  consistency int not null check (consistency between 0 and 100),
  time_ms int not null check (time_ms between 30000 and 90000),
  max_combo int not null check (max_combo between 0 and 2000),
  mistakes int not null check (mistakes between 0 and 2000),
  samples jsonb not null,                      -- traseul, pentru verificarea scorului pe server
  verified boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists arcade_scores_board_idx on public.arcade_scores (game, mode, score desc, created_at);
create index if not exists arcade_scores_user_idx on public.arcade_scores (user_id, created_at desc);

-- ── RLS: fiecare user își vede propriul profil; scorurile sunt doar prin funcții ──

alter table public.arcade_players enable row level security;
alter table public.arcade_scores enable row level security;

drop policy if exists "arcade_players_own_select" on public.arcade_players;
create policy "arcade_players_own_select" on public.arcade_players
  for select to authenticated using (user_id = auth.uid());

-- nicio politică de insert/update/delete pe arcade_scores: doar funcțiile scriu

revoke all on public.arcade_players from anon, authenticated;
grant select on public.arcade_players to authenticated;
revoke all on public.arcade_scores from anon, authenticated;
-- funcția arcade-verify rulează cu service_role și trebuie să citească și să marcheze scorurile
grant select, update on public.arcade_scores to service_role;

-- ── Profil: nickname + opt-in ─────────────────────────────────────────────

create or replace function public.arcade_set_profile(p_nickname text, p_opt_in boolean)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Trebuie să fii conectat.' using errcode = '42501';
  end if;
  if p_nickname is null or p_nickname !~ '^[A-Za-z0-9_]{3,16}$' then
    raise exception 'Pseudonimul: 3–16 caractere, litere, cifre sau _.' using errcode = '22023';
  end if;
  begin
    insert into public.arcade_players (user_id, nickname, opt_in)
    values (uid, p_nickname, coalesce(p_opt_in, false))
    on conflict (user_id) do update
      set nickname = excluded.nickname, opt_in = excluded.opt_in;
  exception when unique_violation then
    raise exception 'Pseudonimul e deja folosit.' using errcode = '23505';
  end;
  return json_build_object('nickname', p_nickname, 'opt_in', coalesce(p_opt_in, false));
end;
$$;

create or replace function public.arcade_my_profile()
returns json
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select json_build_object('nickname', nickname, 'opt_in', opt_in)
       from public.arcade_players where user_id = auth.uid()),
    null::json
  );
$$;

-- ── Trimiterea unui scor ──────────────────────────────────────────────────
-- Verificări de plauzibilitate (nu pot dovedi că jocul a fost jucat corect, vezi limitările din README):
--  * jucătorul e conectat și a acceptat clasamentul
--  * durată 30–90 s; traseu de cel mult 1800 de cadre (5400 de valori); combo și greșeli plauzibile
--  * ranked: challenge_date nul; daily: data trebuie să fie azi sau ieri (ora României)
--  * verified devine true doar prin funcția arcade-verify (recalculează scorul din traseu)
--  * maximum 30 de trimiteri pe oră (rate limit)
--  * client_id unic: a doua trimitere a aceluiași scor e ignorată

create or replace function public.arcade_submit(
  p_client_id uuid,
  p_game text,
  p_mode text,
  p_challenge_date date,
  p_score int,
  p_accuracy int,
  p_completion int,
  p_speed int,
  p_consistency int,
  p_time_ms int,
  p_max_combo int,
  p_mistakes int,
  p_samples jsonb
)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'Europe/Bucharest')::date;
  recent int;
  new_id bigint;
begin
  if uid is null then
    return json_build_object('status', 'auth_required');
  end if;
  if not exists (select 1 from public.arcade_players where user_id = uid and opt_in) then
    return json_build_object('status', 'not_opted_in');
  end if;
  if p_game not in ('perfect_line') then
    raise exception 'Joc necunoscut.' using errcode = '22023';
  end if;
  if p_mode not in ('ranked', 'daily') then
    raise exception 'Mod necunoscut.' using errcode = '22023';
  end if;
  if p_mode = 'daily' and (p_challenge_date is null or p_challenge_date not in (today, today - 1)) then
    raise exception 'Provocarea zilei nu e valabilă.' using errcode = '22023';
  end if;
  if p_mode = 'ranked' and p_challenge_date is not null then
    raise exception 'Clasamentul standard nu are dată.' using errcode = '22023';
  end if;
  if p_samples is null or jsonb_typeof(p_samples) <> 'array' or jsonb_array_length(p_samples) > 5600 then
    raise exception 'Traseu invalid.' using errcode = '22023';
  end if;

  -- rate limit: 30 de trimiteri pe oră
  select count(*) into recent from public.arcade_scores
   where user_id = uid and created_at > now() - interval '1 hour';
  if recent >= 30 then
    return json_build_object('status', 'rate_limited');
  end if;

  insert into public.arcade_scores (
    client_id, user_id, game, mode, challenge_date, score, accuracy, completion, speed,
    consistency, time_ms, max_combo, mistakes, samples
  ) values (
    p_client_id, uid, p_game, p_mode, p_challenge_date, p_score, p_accuracy, p_completion, p_speed,
    p_consistency, p_time_ms, p_max_combo, p_mistakes, p_samples
  )
  on conflict (client_id) do nothing
  returning id into new_id;

  if new_id is null then
    return json_build_object('status', 'duplicate');
  end if;
  return json_build_object('status', 'accepted', 'id', new_id, 'verified', false);
end;
$$;

-- ── Scorurile mele (pentru ecranul de rezultate și pentru starea trimiterilor) ──

create or replace function public.arcade_my_scores(p_limit int default 20)
returns table (client_id uuid, game text, mode text, challenge_date date, score int, verified boolean, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select s.client_id, s.game, s.mode, s.challenge_date, s.score, s.verified, s.created_at
    from public.arcade_scores s
   where s.user_id = auth.uid()
   order by s.created_at desc
   limit least(greatest(p_limit, 1), 50);
$$;

-- ── Clasamente ────────────────────────────────────────────────────────────
-- p_period: 'week' | 'month' | 'all' | 'day' (pentru 'day' trebuie p_date)
-- Fiecare jucător apare o singură dată: cel mai bun scor din perioada aleasă.

create or replace function public.arcade_leaderboard(
  p_game text,
  p_mode text,
  p_period text,
  p_date date default null,
  p_limit int default 50
)
returns table (rnk bigint, nickname text, score int, verified boolean, is_me boolean)
language sql stable security definer set search_path = public
as $$
  with filtered as (
    select s.user_id, s.score, s.verified, s.created_at, p.nickname
      from public.arcade_scores s
      join public.arcade_players p on p.user_id = s.user_id
     where p.opt_in
       and s.game = p_game
       and s.mode = p_mode
       and (
            p_period = 'all'
         or (p_period = 'week'  and s.created_at >= date_trunc('week', now()))
         or (p_period = 'month' and s.created_at >= date_trunc('month', now()))
         or (p_period = 'day'   and s.challenge_date = p_date)
       )
  ),
  best as (
    select distinct on (user_id) user_id, nickname, score, verified, created_at
      from filtered
     order by user_id, score desc, created_at asc
  )
  select row_number() over (order by score desc, created_at asc) as rnk,
         nickname, score, verified,
         (user_id = auth.uid()) as is_me
    from best
   order by score desc, created_at asc
   limit least(greatest(p_limit, 1), 100);
$$;

-- Poziția mea și cel mai bun scor al meu, pentru aceeași perioadă
create or replace function public.arcade_my_rank(
  p_game text,
  p_mode text,
  p_period text,
  p_date date default null
)
returns json
language sql stable security definer set search_path = public
as $$
  with filtered as (
    select s.user_id, s.score, s.created_at
      from public.arcade_scores s
      join public.arcade_players p on p.user_id = s.user_id
     where p.opt_in
       and s.game = p_game
       and s.mode = p_mode
       and (
            p_period = 'all'
         or (p_period = 'week'  and s.created_at >= date_trunc('week', now()))
         or (p_period = 'month' and s.created_at >= date_trunc('month', now()))
         or (p_period = 'day'   and s.challenge_date = p_date)
       )
  ),
  best as (
    select distinct on (user_id) user_id, score, created_at
      from filtered
     order by user_id, score desc, created_at asc
  ),
  me as (select score, created_at from best where user_id = auth.uid())
  select case when not exists (select 1 from me) then json_build_object('best', null, 'rank', null)
              else json_build_object(
                'best', (select score from me),
                'rank', (select count(*) + 1 from best b
                          where b.score > (select score from me)
                             or (b.score = (select score from me) and b.created_at < (select created_at from me))))
         end;
$$;

-- ── Permisiuni: anonimii nu au voie nimic din clasament, doar utilizatorii conectați ──

revoke all on function public.arcade_set_profile(text, boolean) from public;
revoke all on function public.arcade_my_profile() from public;
revoke all on function public.arcade_submit(uuid, text, text, date, int, int, int, int, int, int, int, int, jsonb) from public;
revoke all on function public.arcade_my_scores(int) from public;
revoke all on function public.arcade_leaderboard(text, text, text, date, int) from public;
revoke all on function public.arcade_my_rank(text, text, text, date) from public;

grant execute on function public.arcade_set_profile(text, boolean) to authenticated;
grant execute on function public.arcade_my_profile() to authenticated;
grant execute on function public.arcade_submit(uuid, text, text, date, int, int, int, int, int, int, int, int, jsonb) to authenticated;
grant execute on function public.arcade_my_scores(int) to authenticated;
grant execute on function public.arcade_leaderboard(text, text, text, date, int) to authenticated;
grant execute on function public.arcade_my_rank(text, text, text, date) to authenticated;
