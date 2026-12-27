-- 大挑戰 Kahoot 風格（不用 DROP：新增 _quiz_totals2 與 quiz_join_as）：遊戲暱稱、頭像、每題得分與名次變化、等待室名單
alter table quiz_players add column if not exists nick text, add column if not exists avatar text;

create or replace function _quiz_totals2(g quiz_games) returns table(member_id uuid, nick text, avatar text, seq bigint, total int, rnk bigint)
language plpgsql stable security definer set search_path=public,extensions as $$
#variable_conflict use_column
begin
  return query
  with qs as (
    select (q->>'qkey') qkey, ord-1 as i from jsonb_array_elements(g.sequence) with ordinality as t(q,ord)
     where q->>'usage' <> 'practice' and not (g.voided ? (q->>'qkey')) and ord-1 <= g.idx
       and not (ord-1 = g.idx and g.status in ('open','closed'))
  ), pts as (
    select p.member_id, qs.i, coalesce(a.points,0) pts, coalesce(a.correct,false) ok
      from quiz_players p cross join qs left join quiz_answers a on a.game_id=g.id and a.member_id=p.member_id and a.qkey=qs.qkey
     where p.game_id=g.id
  ), streak as (
    select member_id, i, pts, ok,
      sum(case when ok then 0 else 1 end) over (partition by member_id order by i) grp from pts
  ), s2 as (
    select member_id, pts, ok, grp, row_number() over (partition by member_id, grp order by i) rn from streak
  ), tot as (
    select s2.member_id, sum(s2.pts + case when g.streak_bonus and s2.ok and (s2.rn - case when s2.grp>0 then 1 else 0 end) >= 3 then 50 else 0 end)::int total from s2 group by s2.member_id
  )
  select t.member_id, coalesce(nullif(p.nick,''), m.nickname), coalesce(p.avatar,'a1'), m.seq, coalesce(t.total,0), rank() over (order by coalesce(t.total,0) desc)
    from quiz_players p join members m on m.id=p.member_id left join tot t on t.member_id=p.member_id
   where p.game_id=g.id;
end $$;
revoke all on function _quiz_totals2(quiz_games) from public, anon, authenticated;

-- 排行榜：目前總分、上一題前的名次、本題得分
create or replace function _quiz_board(g quiz_games, lim int) returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare pg quiz_games := g; q jsonb;
begin
  if g.idx < 0 then return '[]'; end if;
  pg.idx := g.idx - 1; pg.status := 'revealed';
  q := g.sequence->g.idx;
  return (select coalesce(jsonb_agg(jsonb_build_object('member_id',c.member_id,'nick',c.nick,'avatar',c.avatar,'total',c.total,'rank',c.rnk,
            'prev_rank',p.rnk,'prev_total',coalesce(p.total,0),
            'gain', case when g.status in ('revealed','ended') then (select points from quiz_answers a where a.game_id=g.id and a.qkey=q->>'qkey' and a.member_id=c.member_id) end)
          order by c.rnk, c.seq),'[]')
    from _quiz_totals2(g) c left join _quiz_totals2(pg) p on p.member_id=c.member_id
    where c.rnk <= lim);
end $$;
revoke all on function _quiz_board(quiz_games,int) from public, anon, authenticated;

create or replace function _quiz_public(g quiz_games) returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare q jsonb; n int; main_n int; out jsonb; showq jsonb;
begin
  if g.id is null then return null; end if;
  n := jsonb_array_length(g.sequence);
  select count(*) into main_n from jsonb_array_elements(g.sequence) x where x->>'usage'<>'practice';
  if g.idx >= 0 and g.idx < n then q := g.sequence->g.idx; end if;
  if q is not null then
    showq := jsonb_build_object('qkey',q->>'qkey','prompt',q->>'prompt','options',q->'options','qtype',q->>'qtype','seconds',(q->>'seconds')::int,
      'usage',q->>'usage','image_url',q->>'image_url','alt',q->>'alt','voided', g.voided ? (q->>'qkey'),
      'number', case when q->>'usage'='practice' then null else (select count(*) from jsonb_array_elements(g.sequence) with ordinality t(x,o) where o-1<=g.idx and x->>'usage'<>'practice') end);
    if g.status in ('revealed','ended') then
      showq := showq || jsonb_build_object('correct',q->>'correct','story',q->>'story',
        'dist',(select coalesce(jsonb_object_agg(choice,c),'{}') from (select choice,count(*) c from quiz_answers where game_id=g.id and qkey=q->>'qkey' group by choice) d),
        'right_n',(select count(*) from quiz_answers where game_id=g.id and qkey=q->>'qkey' and correct));
    end if;
  end if;
  out := jsonb_build_object('id',g.id,'status',g.status,'idx',g.idx,'total_q',n,'main_q',main_n,'is_test',g.is_test,
    'paused', g.paused_at is not null, 'deadline', g.deadline, 'opened_at', g.opened_at, 'now', now(),
    'question', showq, 'streak_bonus', g.streak_bonus,
    'players',(select count(*) from quiz_players where game_id=g.id),
    'roster', case when g.status='lobby' or g.idx < 0 then (select coalesce(jsonb_agg(jsonb_build_object('nick',coalesce(nullif(p.nick,''),m.nickname),'avatar',coalesce(p.avatar,'a1')) order by m.seq desc),'[]')
        from quiz_players p join members m on m.id=p.member_id where p.game_id=g.id) end,
    'answered', case when q is not null then (select count(*) from quiz_answers where game_id=g.id and qkey=q->>'qkey') else 0 end,
    'has_next', g.idx + 1 < n,
    'top', case when g.status in ('revealed','ended') and g.idx >= 0 then _quiz_board(g, case when g.status='ended' then 10 else 5 end) end);
  return out;
end $$;

create or replace function quiz_state(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games := _quiz_current(m.event_id); q jsonb; a quiz_answers; me record; prev_rnk bigint; pl quiz_players; pg quiz_games;
begin
  if g.id is null then return null; end if;
  select * into pl from quiz_players where game_id=g.id and member_id=m.id;
  if g.idx >= 0 and g.idx < jsonb_array_length(g.sequence) then q := g.sequence->g.idx;
    select * into a from quiz_answers where game_id=g.id and qkey=q->>'qkey' and member_id=m.id; end if;
  select * into me from _quiz_totals2(g) t where t.member_id=m.id;
  pg := g; pg.idx := g.idx - 1; pg.status := 'revealed';
  if g.idx >= 1 then select t.rnk into prev_rnk from _quiz_totals2(pg) t where t.member_id=m.id; end if;
  return _quiz_public(g) || jsonb_build_object('joined', pl.game_id is not null,
    'my_nick', coalesce(nullif(pl.nick,''), m.nickname), 'my_avatar', coalesce(pl.avatar, 'a1'), 'default_nick', m.nickname,
    'my_answer', case when a.game_id is not null then jsonb_build_object('choice',a.choice,
         'correct', case when g.status in ('revealed','ended') then a.correct end,
         'points', case when g.status in ('revealed','ended') then a.points end) end,
    'my_total', coalesce(me.total,0), 'my_rank', me.rnk, 'my_prev_rank', prev_rnk,
    'can_answer', pl.game_id is not null and g.status='open' and g.paused_at is null and a.game_id is null and pl.joined_idx < g.idx + 1);
end $$;

create or replace function quiz_join_as(p_code text, p_token text, p_nick text default null, p_avatar text default null) returns void
language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games := _quiz_current(m.event_id); nk text := nullif(btrim(coalesce(p_nick,'')),'');
  av text := case when p_avatar ~ '^a([1-9]|1[0-2])$' then p_avatar else 'a1' end;
begin
  if g.id is null or g.status='ended' then perform _err('NO_GAME'); end if;
  if nk is not null and char_length(nk) > 12 then perform _err('BAD_NICK'); end if;
  insert into quiz_players(game_id,member_id,joined_idx,nick,avatar) values(g.id,m.id, case when g.status in ('open','closed') then g.idx+1 else g.idx end, nk, av)
   on conflict (game_id,member_id) do update set nick=coalesce(excluded.nick, quiz_players.nick), avatar=excluded.avatar;
  perform _bump(m.event_id,'quiz');
end $$;

create or replace function host_quiz_detail(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g quiz_games := _quiz_current(e.id); q jsonb;
begin
  if g.id is null then return null; end if;
  if g.idx >= 0 then q := g.sequence->g.idx; end if;
  return _quiz_public(g) || jsonb_build_object('current_full', q, 'voided', g.voided,
    'sequence_titles',(select jsonb_agg(jsonb_build_object('qkey',x->>'qkey','usage',x->>'usage','prompt',x->>'prompt') order by o) from jsonb_array_elements(g.sequence) with ordinality t(x,o)),
    'standings',(select coalesce(jsonb_agg(jsonb_build_object('nick',nick,'avatar',avatar,'total',total,'rank',rnk) order by rnk, seq),'[]') from _quiz_totals2(g)),
    'dist_live', case when q is not null then (select coalesce(jsonb_object_agg(choice,c),'{}') from (select choice,count(*) c from quiz_answers where game_id=g.id and qkey=q->>'qkey' group by choice) d) end);
end $$;
