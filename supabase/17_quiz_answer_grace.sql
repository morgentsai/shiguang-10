-- 作答要帶題號（延遲送達的答案不會算到下一題）；伺服器卡頓時，主持人還沒揭曉前，逾時 15 秒內送達仍收，答對給最低分 500
create or replace function quiz_answer4(p_code text, p_token text, p_choice text, p_qkey text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games; q jsonb; t numeric; tt numeric; ok boolean; pts int; jidx int; a quiz_answers;
begin
  select qg.* into g from quiz_games qg join events e on e.quiz_game_id=qg.id where e.id=m.event_id for share of qg;
  if g.id is null then perform _err('NOT_OPEN'); end if;
  q := g.sequence->g.idx;
  if g.status <> 'open' or q->>'qkey' is distinct from p_qkey then perform _err('NOT_OPEN'); end if;
  select * into a from quiz_answers where game_id=g.id and qkey=p_qkey and member_id=m.id;
  if a.game_id is not null then return jsonb_build_object('choice',a.choice,'dup',true); end if;
  if g.paused_at is not null then perform _err('PAUSED'); end if;
  select joined_idx into jidx from quiz_players where game_id=g.id and member_id=m.id;
  if jidx is null then perform _err('NOT_JOINED'); end if;
  if jidx >= g.idx + 1 then perform _err('JOINED_LATE'); end if;
  if not exists(select 1 from jsonb_array_elements(q->'options') o where o->>'id'=p_choice) then perform _err('BAD_CHOICE'); end if;
  tt := (q->>'seconds')::numeric;
  t := extract(epoch from (clock_timestamp() - g.opened_at)) - g.paused_secs;
  if t < 0 or t >= tt + 15 then perform _err('TOO_LATE'); end if;
  t := least(t, tt);
  ok := (p_choice = q->>'correct');
  pts := case when ok and q->>'usage'<>'practice' then 500 + floor(500 * (1 - t/tt))::int else 0 end;
  insert into quiz_answers(game_id,qkey,member_id,choice,elapsed,correct,points) values(g.id,p_qkey,m.id,p_choice,t,ok,pts)
    on conflict do nothing;
  return jsonb_build_object('choice',p_choice);
end $$;
grant execute on function quiz_answer4(text,text,text,text) to anon, authenticated;
