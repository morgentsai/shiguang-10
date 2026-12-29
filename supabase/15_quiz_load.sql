-- （2026-12-29）40 人壓力測試後的修正
-- 40 人同時作答時，每一次作答都廣播給所有手機會讓資料庫塞車。
-- 新函式：作答不廣播（主控台與投影自己定時更新人數）；加入改用 quiz_join 頻道，手機可以慢慢更新。舊函式保留。
create or replace function quiz_answer2(p_code text, p_token text, p_choice text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games; q jsonb; t numeric; tt numeric; ok boolean; pts int; jidx int; a quiz_answers;
begin
  select qg.* into g from quiz_games qg join events e on e.quiz_game_id=qg.id where e.id=m.event_id;
  if g.id is null or g.status <> 'open' then perform _err('NOT_OPEN'); end if;
  if g.paused_at is not null then perform _err('PAUSED'); end if;
  select joined_idx into jidx from quiz_players where game_id=g.id and member_id=m.id;
  if jidx is null then perform _err('NOT_JOINED'); end if;
  if jidx >= g.idx + 1 then perform _err('JOINED_LATE'); end if;
  q := g.sequence->g.idx;
  select * into a from quiz_answers where game_id=g.id and qkey=q->>'qkey' and member_id=m.id;
  if a.game_id is not null then return jsonb_build_object('choice',a.choice,'dup',true); end if;
  if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=p_choice) then perform _err('BAD_CHOICE'); end if;
  tt := (q->>'seconds')::numeric;
  t := extract(epoch from (clock_timestamp() - g.opened_at)) - g.paused_secs;
  if t < 0 or t >= tt then perform _err('TOO_LATE'); end if;
  ok := (p_choice = q->>'correct');
  pts := case when ok and q->>'usage'<>'practice' then 500 + floor(500 * (1 - t/tt))::int else 0 end;
  insert into quiz_answers(game_id,qkey,member_id,choice,elapsed,correct,points) values(g.id,q->>'qkey',m.id,p_choice,t,ok,pts)
    on conflict do nothing;
  return jsonb_build_object('choice',p_choice);
end $$;
grant execute on function quiz_answer2(text,text,text) to anon, authenticated;
create or replace function quiz_join2(p_code text, p_token text, p_nick text default null, p_avatar text default null) returns void
language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games := _quiz_current(m.event_id); nk text := nullif(btrim(coalesce(p_nick,'')),'');
  av text := case when p_avatar ~ '^a([1-9]|1[0-2])$' then p_avatar else 'a1' end;
begin
  if g.id is null or g.status='ended' then perform _err('NO_GAME'); end if;
  if nk is not null and char_length(nk) > 12 then perform _err('BAD_NICK'); end if;
  insert into quiz_players(game_id,member_id,joined_idx,nick,avatar) values(g.id,m.id, case when g.status in ('open','closed') then g.idx+1 else g.idx end, nk, av)
   on conflict (game_id,member_id) do update set nick=coalesce(excluded.nick, quiz_players.nick), avatar=excluded.avatar;
  perform _bump(m.event_id,'quiz_join');
end $$;
grant execute on function quiz_join2(text,text,text,text) to anon, authenticated;
