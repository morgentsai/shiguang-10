-- 大挑戰快照：每次主持人換題／揭曉只算一次題目與排名，40 支手機共用結果。舊函式全部保留。
create table if not exists quiz_snaps(
  game_id uuid not null references quiz_games(id) on delete cascade,
  version int not null,
  pub jsonb not null, ranks jsonb not null, standings jsonb not null,
  primary key(game_id, version)
);
alter table quiz_snaps enable row level security;

create or replace function _quiz_snap(g quiz_games) returns quiz_snaps language plpgsql security definer set search_path=public,extensions as $$
declare s quiz_snaps; pg quiz_games := g; prev jsonb := '{}';
begin
  select * into s from quiz_snaps where game_id=g.id and version=g.version;
  if found then return s; end if;
  perform pg_advisory_xact_lock(hashtextextended(g.id::text, g.version));
  select * into s from quiz_snaps where game_id=g.id and version=g.version;
  if found then return s; end if;
  if g.idx >= 1 then
    pg.idx := g.idx - 1; pg.status := 'revealed';
    select coalesce(jsonb_object_agg(member_id, rnk) filter (where member_id is not null),'{}') into prev from _quiz_totals2(pg);
  end if;
  s.game_id := g.id; s.version := g.version; s.pub := _quiz_public(g);
  -- 還沒有計分題時 _quiz_totals2 的 member_id 是空的，要略過
  select coalesce(jsonb_object_agg(member_id, jsonb_build_object('t',total,'r',rnk,'p',prev->(member_id::text))) filter (where member_id is not null),'{}'),
         coalesce(jsonb_agg(jsonb_build_object('nick',nick,'avatar',avatar,'total',total,'rank',rnk) order by rnk, seq),'[]')
    into s.ranks, s.standings from _quiz_totals2(g);
  insert into quiz_snaps values(s.game_id,s.version,s.pub,s.ranks,s.standings) on conflict do nothing;
  return s;
end $$;

-- 快照＋會即時變動的人數與時間
create or replace function _quiz_live(g quiz_games, s quiz_snaps) returns jsonb language sql security definer set search_path=public,extensions as $$
  select s.pub || jsonb_build_object('now',now(),
    'players',(select count(*) from quiz_players where game_id=g.id),
    'answered',case when g.idx>=0 then (select count(*) from quiz_answers where game_id=g.id and qkey=g.sequence->g.idx->>'qkey') else 0 end)
$$;

create or replace function quiz_state2(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games := _quiz_current(m.event_id); s quiz_snaps; a quiz_answers; pl quiz_players; me jsonb; pub jsonb;
begin
  if g.id is null then return null; end if;
  select * into pl from quiz_players where game_id=g.id and member_id=m.id;
  if g.idx < 0 then pub := _quiz_public(g);
  else
    s := _quiz_snap(g); pub := _quiz_live(g,s); me := s.ranks->(m.id::text);
    select * into a from quiz_answers where game_id=g.id and qkey=g.sequence->g.idx->>'qkey' and member_id=m.id;
  end if;
  return pub || jsonb_build_object('joined', pl.game_id is not null,
    'my_nick', coalesce(nullif(pl.nick,''), m.nickname), 'my_avatar', coalesce(pl.avatar, 'a1'), 'default_nick', m.nickname,
    'my_answer', case when a.game_id is not null then jsonb_build_object('choice',a.choice,
         'correct', case when g.status in ('revealed','ended') then a.correct end,
         'points', case when g.status in ('revealed','ended') then a.points end) end,
    'my_total', coalesce((me->>'t')::int,0), 'my_rank', me->'r', 'my_prev_rank', me->'p',
    'can_answer', pl.game_id is not null and g.status='open' and g.paused_at is null and a.game_id is null and pl.joined_idx < g.idx + 1);
end $$;

create or replace function host_quiz_detail2(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g quiz_games := _quiz_current(e.id); q jsonb; s quiz_snaps;
begin
  if g.id is null then return null; end if;
  if g.idx < 0 then return host_quiz_detail(p_code,p_key); end if;
  q := g.sequence->g.idx; s := _quiz_snap(g);
  return _quiz_live(g,s) || jsonb_build_object('current_full', q, 'voided', g.voided, 'standings', s.standings,
    'sequence_titles',(select jsonb_agg(jsonb_build_object('qkey',x->>'qkey','usage',x->>'usage','prompt',x->>'prompt') order by o) from jsonb_array_elements(g.sequence) with ordinality t(x,o)),
    'dist_live',(select coalesce(jsonb_object_agg(choice,c),'{}') from (select choice,count(*) c from quiz_answers where game_id=g.id and qkey=q->>'qkey' group by choice) d));
end $$;

create or replace function screen_state2(p_code text, p_skey text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code); g quiz_games; payload jsonb;
begin
  if e.screen_mode <> 'quiz' then return screen_state(p_code,p_skey); end if;
  if e.screen_key <> coalesce(p_skey,'') then perform pg_sleep(0.5); perform _err('SCREEN_AUTH'); end if;
  g := _quiz_current(e.id);
  if g.id is not null then payload := case when g.idx < 0 then _quiz_public(g) else _quiz_live(g,_quiz_snap(g)) end; end if;
  return jsonb_build_object('mode',e.screen_mode,'opts',e.screen_opts,'name',e.name,'subtitle',e.subtitle,'date_text',e.date_text,
    'event_id',e.id,'payload',payload,'now',now());
end $$;

-- 作答時鎖住本場狀態（for share），揭曉會等進行中的作答寫完，分數不會漏算
create or replace function quiz_answer3(p_code text, p_token text, p_choice text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare gid uuid;
begin
  select e.quiz_game_id into gid from events e where e.code=p_code;
  perform 1 from quiz_games where id=gid for share;
  return quiz_answer2(p_code,p_token,p_choice);
end $$;

revoke all on function _quiz_snap(quiz_games) from public, anon, authenticated;
revoke all on function _quiz_live(quiz_games,quiz_snaps) from public, anon, authenticated;
grant execute on function quiz_state2(text,text), host_quiz_detail2(text,text), screen_state2(text,text), quiz_answer3(text,text,text) to anon, authenticated;
