-- Papu Arcade: clasament pentru Flappy Scissors (rulează DUPĂ migration-4-arcade.sql).
-- Refolosește profilurile din arcade_players (pseudonim + opt-in). Nu modifică programările.
--
-- Limitări (documentate, nu pot fi eliminate fără un server care reface jocul):
--  * scorul nu e reprodus pe server; verificăm doar plauzibilitatea: scorul nu poate depăși
--    ritmul maxim al stâlpilor în durata raportată, și există un rate limit
--  * un client modificat poate trimite un scor fals în limitele acestea

create table if not exists public.flappy_scores (
  id bigserial primary key,
  client_id uuid not null unique,             -- generat pe telefon; blochează trimiterile duble
  user_id uuid not null references auth.users(id) on delete cascade,
  score int not null check (score between 1 and 5000),
  duration_ms int not null check (duration_ms between 1000 and 3600000),
  created_at timestamptz not null default now()
);
create index if not exists flappy_scores_board_idx on public.flappy_scores (score desc, created_at);
create index if not exists flappy_scores_user_idx on public.flappy_scores (user_id, created_at desc);

alter table public.flappy_scores enable row level security;
-- nicio politică: scrierea și citirea trec doar prin funcțiile de mai jos
revoke all on public.flappy_scores from anon, authenticated;

-- ── Trimiterea unui scor ──────────────────────────────────────────────────
-- Plafon: un stâlp la cel mult ~1,05 s la viteza maximă (230 px/s, distanță 220 px);
-- lăsăm 20% marjă și 3 puncte în plus pentru primul stâlp.

create or replace function public.flappy_submit(p_client_id uuid, p_score int, p_duration_ms int)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  recent int;
  new_id bigint;
begin
  if uid is null then
    return json_build_object('status', 'auth_required');
  end if;
  if not exists (select 1 from public.arcade_players where user_id = uid and opt_in) then
    return json_build_object('status', 'not_opted_in');
  end if;
  if p_score is null or p_score < 1 or p_score > 5000 then
    raise exception 'Scor invalid.' using errcode = '22023';
  end if;
  if p_duration_ms is null or p_duration_ms < 1000 or p_duration_ms > 3600000 then
    raise exception 'Durată invalidă.' using errcode = '22023';
  end if;
  if p_score > (p_duration_ms / 1000.0) * 1.2 + 3 then
    raise exception 'Scor imposibil pentru durata jocului.' using errcode = '22023';
  end if;

  select count(*) into recent from public.flappy_scores
   where user_id = uid and created_at > now() - interval '1 hour';
  if recent >= 60 then
    return json_build_object('status', 'rate_limited');
  end if;

  insert into public.flappy_scores (client_id, user_id, score, duration_ms)
  values (p_client_id, uid, p_score, p_duration_ms)
  on conflict (client_id) do nothing
  returning id into new_id;

  if new_id is null then
    return json_build_object('status', 'duplicate');
  end if;
  return json_build_object('status', 'accepted', 'id', new_id);
end;
$$;

-- ── Clasament: cel mai bun scor al fiecărui jucător din perioadă ──────────
-- p_period: 'week' | 'month' | 'all'

create or replace function public.flappy_leaderboard(p_period text, p_limit int default 10)
returns table (rnk bigint, nickname text, score int, is_me boolean)
language sql stable security definer set search_path = public
as $$
  with filtered as (
    select s.user_id, s.score, s.created_at, p.nickname
      from public.flappy_scores s
      join public.arcade_players p on p.user_id = s.user_id
     where p.opt_in
       and (
            p_period = 'all'
         or (p_period = 'week'  and s.created_at >= date_trunc('week', now()))
         or (p_period = 'month' and s.created_at >= date_trunc('month', now()))
       )
  ),
  best as (
    select distinct on (user_id) user_id, nickname, score, created_at
      from filtered
     order by user_id, score desc, created_at asc
  )
  select row_number() over (order by score desc, created_at asc) as rnk,
         nickname, score,
         (user_id = auth.uid()) as is_me
    from best
   order by score desc, created_at asc
   limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.flappy_submit(uuid, int, int) from public;
revoke all on function public.flappy_leaderboard(text, int) from public;
grant execute on function public.flappy_submit(uuid, int, int) to authenticated;
grant execute on function public.flappy_leaderboard(text, int) to authenticated;
