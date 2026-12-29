-- 後台「再給 15 秒」：伺服器卡頓時延長作答，不必作廢。可以連按，時間到但還沒揭曉時也能按
create or replace function host_quiz_extend(p_code text, p_key text, p_idx int, p_secs int default 15) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g quiz_games;
begin
  select qg.* into g from quiz_games qg where qg.id=e.quiz_game_id for update;
  if g.id is null then perform _err('NO_GAME'); end if;
  if g.status <> 'open' or g.idx is distinct from p_idx then perform _err('BAD_PHASE'); end if;   -- 帶題號，延遲送達時不會加到下一題
  update quiz_games set deadline = greatest(g.deadline, coalesce(g.paused_at, clock_timestamp())) + make_interval(secs => least(greatest(p_secs,5),60)),
    version = version+1 where id=g.id;
  perform _bump(e.id,'quiz');
  return jsonb_build_object('ok',true);
end $$;
revoke all on function host_quiz_extend(text,text,int,int) from public;
grant execute on function host_quiz_extend(text,text,int,int) to anon, authenticated;

-- 收答案的期限改看 deadline（沒延長時和原本一樣：題目秒數＋暫停時間＋15 秒寬限）。計分不變，超過原本秒數答對一律 500 分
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
  if t < 0 or clock_timestamp() >= g.deadline + interval '15 seconds' then perform _err('TOO_LATE'); end if;
  t := least(t, tt);
  ok := (p_choice = q->>'correct');
  pts := case when ok and q->>'usage'<>'practice' then 500 + floor(500 * (1 - t/tt))::int else 0 end;
  insert into quiz_answers(game_id,qkey,member_id,choice,elapsed,correct,points) values(g.id,p_qkey,m.id,p_choice,t,ok,pts)
    on conflict do nothing;
  return jsonb_build_object('choice',p_choice);
end $$;
grant execute on function quiz_answer4(text,text,text,text) to anon, authenticated;
