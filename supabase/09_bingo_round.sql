-- 門檻 0＝「每人講完一輪才結算」：還沒在競賽階段講過的已鎖卡玩家（聽眾除外）
create or replace function _bingo_remaining(gid uuid) returns int language sql stable security definer set search_path=public,extensions as $$
  select count(*)::int from bingo_cards c
  where c.game_id=gid and c.locked
    and not exists(select 1 from bingo_flags f where f.game_id=gid and f.member_id=c.member_id and f.flag='listener')
    and not exists(select 1 from bingo_events ev where ev.game_id=gid and ev.member_id=c.member_id and ev.phase='contest' and not ev.undone)
$$;
revoke execute on function _bingo_remaining(uuid) from public, anon, authenticated;
alter table bingo_games alter column threshold set default 0;

create or replace function _bingo_public(g bingo_games) returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare called text[]; comp jsonb; t jsonb;
begin
  if g.id is null then return null; end if;
  called := _bingo_called(g.id);
  if g.settle is not null then comp := g.settle; else comp := _bingo_compute(g.id, called); end if;
  t := g.turn;
  if t is not null and coalesce(t->>'state','') <> 'sharing' then t := t - 'topic_id'; end if;
  return jsonb_build_object('id',g.id,'label',g.label,'is_test',g.is_test,'status',g.status,'paused',g.paused,
    'topics',g.topics,'threshold',g.threshold,'seconds',g.seconds,'award_names',g.award_names,'version',g.version,
    'turn',t,'called',to_jsonb(called),'called_free',to_jsonb(_bingo_called_free(g.id)),
    'distinct',coalesce(array_length(called,1),0),
    'locked_count',(select count(*) from bingo_cards where game_id=g.id and locked),
    'shared_count',(select count(distinct member_id) from bingo_events where game_id=g.id and not undone),
    'remaining',_bingo_remaining(g.id),
    'players',(select count(*) from bingo_cards c where c.game_id=g.id and c.locked and not exists(select 1 from bingo_flags f where f.game_id=g.id and f.member_id=c.member_id and f.flag='listener')),
    'recent',coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
        select jsonb_build_object('id',ev.id,'nick',m.nickname,'topic_id',ev.topic_id,'phase',ev.phase,
          'new', ev.id = (select min(id) from bingo_events e2 where e2.game_id=g.id and e2.topic_id=ev.topic_id and e2.phase=ev.phase and not e2.undone)) x
        from bingo_events ev left join members m on m.id=ev.member_id where ev.game_id=g.id and not ev.undone order by ev.id desc limit 10) s),'[]'),
    'top', case when g.status in ('playing','settled','free','ended') then
        (select coalesce(jsonb_agg(s),'[]') from jsonb_array_elements(comp->'standings') s where (s->>'rank')::int <= 5 and (s->>'lines')::int>0) end,
    'settle', case when g.settle is not null then g.settle - 'standings' end,
    'now', now());
end $$;

create or replace function host_bingo_phase(p_code text, p_key text, p_action text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games := _bingo_current(e.id); ntop int; called text[];
begin
  if g.id is null then perform _err('NO_GAME'); end if;
  select count(distinct v->>'title') into ntop from jsonb_array_elements(g.topics) v;
  if p_action='open' then
    if g.status <> 'prep' then perform _err('BAD_PHASE'); end if;
    if ntop < 16 or ntop <> jsonb_array_length(g.topics) then perform _err('TOPICS_INVALID'); end if;
    if g.threshold < 0 or g.threshold > ntop then perform _err('THRESHOLD_INVALID'); end if;
    update bingo_games set status='picking', version=version+1 where id=g.id;
  elsif p_action='start' then
    if g.status <> 'picking' then perform _err('BAD_PHASE'); end if;
    if not exists(select 1 from bingo_cards where game_id=g.id and locked) then perform _err('NO_LOCKED_CARD'); end if;
    update bingo_games set status='playing', version=version+1 where id=g.id;
  elsif p_action='back_to_picking' then
    if g.status <> 'playing' or exists(select 1 from bingo_events where game_id=g.id and not undone) then perform _err('BAD_PHASE'); end if;
    update bingo_games set status='picking', turn=null, version=version+1 where id=g.id;
  elsif p_action='settle_now' then
    if g.status <> 'playing' then perform _err('BAD_PHASE'); end if;
    called := _bingo_called(g.id);
    update bingo_games set status='settled', turn=null,
      settle=_bingo_compute(g.id, called) || jsonb_build_object('early',true,'trigger_event',null,'at',now()), version=version+1 where id=g.id;
  elsif p_action='unsettle' then
    if g.status not in ('settled','free') or exists(select 1 from bingo_events where game_id=g.id and phase='free' and not undone) then perform _err('UNDO_FREE_FIRST'); end if;
    update bingo_games set status='playing', settle=null, version=version+1 where id=g.id;
  elsif p_action='free' then
    if g.status <> 'settled' then perform _err('BAD_PHASE'); end if;
    update bingo_games set status='free', version=version+1 where id=g.id;
  elsif p_action='end' then
    if g.status not in ('settled','free') then perform _err('BAD_PHASE'); end if;
    update bingo_games set status='ended', turn=null, version=version+1 where id=g.id;
  elsif p_action='pause' then
    update bingo_games set paused=not paused, version=version+1 where id=g.id;
  else perform _err('BAD_ACTION'); end if;
  perform _bump(e.id,'bingo');
  return jsonb_build_object('ok',true);
end $$;

create or replace function host_bingo_confirm(p_code text, p_key text, p_op text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games; eid bigint; called text[]; ph text; newd boolean;
begin
  select b.* into g from bingo_games b where b.id=e.bingo_game_id for update;
  if exists(select 1 from bingo_events where op_id=p_op) then return jsonb_build_object('dup',true); end if;
  if g.id is null or g.turn is null or g.turn->>'topic_id' is null then perform _err('NO_CHOICE'); end if;
  if g.status not in ('playing','settled','free') then perform _err('BAD_PHASE'); end if;
  if g.paused then perform _err('PAUSED'); end if;
  ph := case when g.status='playing' then 'contest' else 'free' end;
  newd := not exists(select 1 from bingo_events where game_id=g.id and phase=ph and topic_id=g.turn->>'topic_id' and not undone);
  insert into bingo_events(game_id,member_id,topic_id,phase,op_id) values(g.id,(g.turn->>'member_id')::uuid,g.turn->>'topic_id',ph,p_op) returning id into eid;
  update bingo_games set turn=null, version=version+1 where id=g.id;
  if ph='contest' then
    called := _bingo_called(g.id);
    if (g.threshold > 0 and array_length(called,1) >= g.threshold) or (g.threshold = 0 and _bingo_remaining(g.id) = 0) then
      update bingo_games set status='settled',
        settle=_bingo_compute(g.id, called) || jsonb_build_object('early',false,'trigger_event',eid,'at',now()) where id=g.id;
    end if;
  end if;
  perform _bump(e.id,'bingo');
  return jsonb_build_object('event',eid,'new',newd,'phase',ph);
end $$;

create or replace function host_bingo_new(p_code text, p_key text, p_topics jsonb, p_threshold int, p_seconds int, p_awards jsonb, p_test boolean default false)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games; cur bingo_games := _bingo_current(e.id);
begin
  if cur.id is not null and cur.status in ('playing','settled') then perform _err('GAME_RUNNING'); end if;
  insert into bingo_games(event_id,topics,threshold,seconds,award_names,is_test,label)
   values(e.id,coalesce(p_topics,'[]'),coalesce(p_threshold,0),coalesce(p_seconds,20),coalesce(p_awards,'["青春快手獎","回憶達人獎","通識賓果王"]'),coalesce(p_test,false),
     case when p_test then '回憶賓果（試玩）' else '回憶賓果' end)
   returning * into g;
  update events set bingo_game_id=g.id where id=e.id;
  perform _bump(e.id,'bingo');
  return jsonb_build_object('id',g.id);
end $$;
