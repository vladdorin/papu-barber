-- Papu Run: clasament. Rulează DUPĂ migration-4-arcade.sql (folosește arcade_players).
-- Scorul = metri + 5 puncte per monedă. Serverul verifică consistența și plauzibilitatea (nu reface jocul).

create table if not exists public.run_scores (
  id bigserial primary key,
  client_id uuid not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  score int not null check (score between 0 and 100000),
  distance_m int not null check (distance_m between 0 and 200000),
  coins int not null check (coins between 0 and 20000),
  duration_ms int not null check (duration_ms between 1000 and 3600000),
  created_at timestamptz not null default now()
);
create index if not exists run_scores_board_idx on public.run_scores (score desc, created_at);
create index if not exists run_scores_user_idx on public.run_scores (user_id, created_at desc);

alter table public.run_scores enable row level security;
revoke all on public.run_scores from anon, authenticated;

create or replace function public.run_submit(p_client_id uuid, p_score int, p_distance_m int, p_coins int, p_duration_ms int)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  sec numeric := p_duration_ms / 1000.0;
  recent int;
  new_id bigint;
begin
  if uid is null then
    return json_build_object('status', 'auth_required');
  end if;
  if not exists (select 1 from public.arcade_players where user_id = uid and opt_in) then
    return json_build_object('status', 'not_opted_in');
  end if;
  if p_duration_ms is null or p_duration_ms < 1000 or p_duration_ms > 3600000 then
    raise exception 'Durată invalidă.' using errcode = '22023';
  end if;
  -- scorul trebuie să se potrivească cu distanța și monedele
  if p_score is distinct from (p_distance_m + 5 * p_coins) then
    raise exception 'Scor inconsistent.' using errcode = '22023';
  end if;
  -- viteza maximă e 430 px/s, iar 10 px = 1 m; cel mult 8 monede pe gol, cu cam un gol pe secundă
  if p_distance_m > (43 * sec + 20) then
    raise exception 'Distanță imposibilă pentru durata jocului.' using errcode = '22023';
  end if;
  if p_coins > (9 * sec + 5) then
    raise exception 'Monede imposibile pentru durata jocului.' using errcode = '22023';
  end if;

  select count(*) into recent from public.run_scores
   where user_id = uid and created_at > now() - interval '1 hour';
  if recent >= 60 then
    return json_build_object('status', 'rate_limited');
  end if;

  insert into public.run_scores (client_id, user_id, score, distance_m, coins, duration_ms)
  values (p_client_id, uid, p_score, p_distance_m, p_coins, p_duration_ms)
  on conflict (client_id) do nothing
  returning id into new_id;

  if new_id is null then
    return json_build_object('status', 'duplicate');
  end if;
  return json_build_object('status', 'accepted', 'id', new_id);
end;
$$;

-- p_period: 'week' | 'month' | 'all'
create or replace function public.run_leaderboard(p_period text, p_limit int default 10)
returns table (rnk bigint, nickname text, score int, is_me boolean)
language sql stable security definer set search_path = public
as $$
  with filtered as (
    select s.user_id, s.score, s.created_at, p.nickname
      from public.run_scores s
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

revoke all on function public.run_submit(uuid, int, int, int, int) from public;
revoke all on function public.run_leaderboard(text, int) from public;
grant execute on function public.run_submit(uuid, int, int, int, int) to authenticated;
grant execute on function public.run_leaderboard(text, int) to authenticated;
