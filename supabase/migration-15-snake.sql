-- Hair Snake: clasament. Rulează DUPĂ migration-4-arcade.sql (folosește arcade_players).
-- Scorul = smocuri + 5 × smocuri aurii. Serverul verifică consistența și plauzibilitatea (nu reface jocul).
-- Rulează în Supabase SQL Editor, o singură dată. Se poate rula din nou fără probleme.

create table if not exists public.snake_scores (
  id bigserial primary key,
  client_id uuid not null unique,              -- generat pe telefon; blochează trimiterile duble
  user_id uuid not null references auth.users(id) on delete cascade,
  score int not null check (score between 1 and 5000),
  tufts int not null check (tufts between 0 and 320),
  golden int not null check (golden between 0 and 60),
  duration_ms int not null check (duration_ms between 1000 and 3600000),
  created_at timestamptz not null default now()
);
create index if not exists snake_scores_board_idx on public.snake_scores (score desc, created_at);
create index if not exists snake_scores_user_idx on public.snake_scores (user_id, created_at desc);

alter table public.snake_scores enable row level security;
-- nicio politică: scrierea și citirea trec doar prin funcțiile de mai jos
revoke all on public.snake_scores from anon, authenticated;
grant all on public.snake_scores to service_role;
grant usage, select on sequence public.snake_scores_id_seq to service_role;

create or replace function public.snake_submit(p_client_id uuid, p_score int, p_tufts int, p_golden int, p_duration_ms int)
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
  if p_tufts is null or p_golden is null or p_tufts < 0 or p_golden < 0 or p_tufts > 320 then
    raise exception 'Date invalide.' using errcode = '22023';
  end if;
  -- scorul trebuie să se potrivească cu smocurile strânse
  if p_score is distinct from (p_tufts + 5 * p_golden) or p_score < 1 then
    raise exception 'Scor inconsistent.' using errcode = '22023';
  end if;
  -- cel mai rapid pas e 0,075 s: cel mult ~13 smocuri pe secundă (plus o marjă)
  if p_tufts > ceil(sec * 14) + 3 then
    raise exception 'Prea multe smocuri pentru durata jocului.' using errcode = '22023';
  end if;
  -- un smoc auriu apare doar la fiecare al 7-lea smoc
  if p_golden > floor(p_tufts / 7.0) + 1 then
    raise exception 'Prea multe smocuri aurii.' using errcode = '22023';
  end if;

  select count(*) into recent from public.snake_scores
   where user_id = uid and created_at > now() - interval '1 hour';
  if recent >= 60 then
    return json_build_object('status', 'rate_limited');
  end if;

  insert into public.snake_scores (client_id, user_id, score, tufts, golden, duration_ms)
  values (p_client_id, uid, p_score, p_tufts, p_golden, p_duration_ms)
  on conflict (client_id) do nothing
  returning id into new_id;

  if new_id is null then
    return json_build_object('status', 'duplicate');
  end if;
  return json_build_object('status', 'accepted', 'id', new_id);
end;
$$;

-- p_period: 'week' | 'month' | 'all'
create or replace function public.snake_leaderboard(p_period text, p_limit int default 10)
returns table (rnk bigint, nickname text, score int, is_me boolean)
language sql stable security definer set search_path = public
as $$
  with filtered as (
    select s.user_id, s.score, s.created_at, p.nickname
      from public.snake_scores s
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

revoke all on function public.snake_submit(uuid, int, int, int, int) from public;
revoke all on function public.snake_leaderboard(text, int) from public;
grant execute on function public.snake_submit(uuid, int, int, int, int) to authenticated;
grant execute on function public.snake_leaderboard(text, int) to authenticated;
