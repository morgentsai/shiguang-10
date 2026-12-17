create table bingo_games(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  label text not null default '回憶賓果',
  is_test boolean not null default false,
  status text not null default 'prep' check (status in ('prep','picking','playing','settled','free','ended')),
  topics jsonb not null default '[]',
  threshold int not null default 20,
  seconds int not null default 20,
  award_names jsonb not null default '["青春快手獎","回憶達人獎","通識賓果王"]',
  paused boolean not null default false,
  turn jsonb,
  settle jsonb,
  version int not null default 0,
  created_at timestamptz not null default now()
);
create table bingo_cards(
  game_id uuid not null references bingo_games(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  cells text[] not null default array_fill(''::text, array[16]),
  locked boolean not null default false,
  locked_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key(game_id, member_id)
);
create table bingo_flags(
  game_id uuid not null references bingo_games(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  flag text check (flag in ('later','listener')),
  primary key(game_id, member_id)
);
create table bingo_events(
  id bigserial primary key,
  game_id uuid not null references bingo_games(id) on delete cascade,
  member_id uuid references members(id) on delete set null,
  topic_id text not null,
  phase text not null check (phase in ('contest','free')),
  op_id text not null unique,
  undone boolean not null default false,
  created_at timestamptz not null default now()
);
alter table bingo_games enable row level security;
alter table bingo_cards enable row level security;
alter table bingo_flags enable row level security;
alter table bingo_events enable row level security;

create function _bingo_lines(cells text[], called text[]) returns int language sql immutable as $$
  select count(*)::int from (values (array[1,2,3,4]),(array[5,6,7,8]),(array[9,10,11,12]),(array[13,14,15,16]),
     (array[1,5,9,13]),(array[2,6,10,14]),(array[3,7,11,15]),(array[4,8,12,16]),(array[1,6,11,16]),(array[4,7,10,13])) l(idx)
  where (select bool_and(cells[i] = any(coalesce(called,'{}'::text[]))) from unnest(idx) i)
$$;

-- ordered distinct contest topics (first occurrence)
create function _bingo_called(gid uuid) returns text[] language sql stable security definer set search_path=public,extensions as $$
  select coalesce(array_agg(topic_id order by first_id),'{}') from (
    select topic_id, min(id) first_id from bingo_events where game_id=gid and phase='contest' and not undone group by topic_id) t
$$;
create function _bingo_called_free(gid uuid) returns text[] language sql stable security definer set search_path=public,extensions as $$
  select coalesce(array_agg(distinct topic_id),'{}') from bingo_events where game_id=gid and phase='free' and not undone
$$;

-- full standings over a given called list
create function _bingo_compute(gid uuid, called text[]) returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare n int := coalesce(array_length(called,1),0); k int; fast_k int; master_k int;
  rows jsonb; fast jsonb := '[]'; master jsonb := '[]'; king jsonb := '[]'; maxl int;
begin
  for k in 1..n loop
    if fast_k is null and exists(select 1 from bingo_cards where game_id=gid and locked and _bingo_lines(cells, called[1:k])>=1) then fast_k := k; end if;
    if master_k is null and exists(select 1 from bingo_cards where game_id=gid and locked and _bingo_lines(cells, called[1:k])>=3) then master_k := k; end if;
    exit when fast_k is not null and master_k is not null;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('member_id',member_id,'nick',nickname,'lines',lines,'hits',hits,'rank',rnk) order by lines desc, seq),'[]'),
         max(lines)
    into rows, maxl
  from (select c.member_id, m.nickname, m.seq, _bingo_lines(c.cells,called) lines,
          (select count(*) from unnest(c.cells) x where x = any(called))::int hits,
          rank() over (order by _bingo_lines(c.cells,called) desc) rnk
        from bingo_cards c join members m on m.id=c.member_id where c.game_id=gid and c.locked) t;
  if fast_k is not null then
    select coalesce(jsonb_agg(jsonb_build_object('member_id',c.member_id,'nick',m.nickname) order by m.seq),'[]') into fast
    from bingo_cards c join members m on m.id=c.member_id where c.game_id=gid and c.locked and _bingo_lines(c.cells, called[1:fast_k])>=1;
  end if;
  if master_k is not null then
    select coalesce(jsonb_agg(jsonb_build_object('member_id',c.member_id,'nick',m.nickname) order by m.seq),'[]') into master
    from bingo_cards c join members m on m.id=c.member_id where c.game_id=gid and c.locked and _bingo_lines(c.cells, called[1:master_k])>=3;
  end if;
  if coalesce(maxl,0) >= 1 then
    select coalesce(jsonb_agg(jsonb_build_object('member_id',c.member_id,'nick',m.nickname) order by m.seq),'[]') into king
    from bingo_cards c join members m on m.id=c.member_id where c.game_id=gid and c.locked and _bingo_lines(c.cells, called)=maxl;
  end if;
  return jsonb_build_object('called',to_jsonb(called),'count',n,'standings',rows,
    'fast',fast,'fast_at',fast_k,'master',master,'master_at',master_k,'king',king,'max_lines',coalesce(maxl,0));
end $$;

create function _bingo_current(eid uuid) returns bingo_games language plpgsql security definer set search_path=public,extensions as $$
declare g bingo_games;
begin
  select b.* into g from bingo_games b join events e on e.bingo_game_id=b.id where e.id=eid;
  return g;
end $$;

create function _bingo_public(g bingo_games) returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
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
    'recent',coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
        select jsonb_build_object('id',ev.id,'nick',m.nickname,'topic_id',ev.topic_id,'phase',ev.phase,
          'new', ev.id = (select min(id) from bingo_events e2 where e2.game_id=g.id and e2.topic_id=ev.topic_id and e2.phase=ev.phase and not e2.undone)) x
        from bingo_events ev left join members m on m.id=ev.member_id where ev.game_id=g.id and not ev.undone order by ev.id desc limit 10) s),'[]'),
    'top', case when g.status in ('playing','settled','free','ended') then
        (select coalesce(jsonb_agg(s),'[]') from jsonb_array_elements(comp->'standings') s where (s->>'rank')::int <= 5 and (s->>'lines')::int>0) end,
    'settle', case when g.settle is not null then g.settle - 'standings' end,
    'now', now());
end $$;

create function bingo_state(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g bingo_games := _bingo_current(m.event_id); c bingo_cards; pub jsonb; called text[]; t jsonb; f text;
begin
  if g.id is null then return null; end if;
  pub := _bingo_public(g);
  select * into c from bingo_cards where game_id=g.id and member_id=m.id;
  select flag into f from bingo_flags where game_id=g.id and member_id=m.id;
  called := _bingo_called(g.id);
  if g.settle is not null then called := array(select jsonb_array_elements_text(g.settle->'called')); end if;
  t := g.turn;
  return pub || jsonb_build_object(
    'my_turn', (t is not null and t->>'member_id' = m.id::text),
    'my_choice', case when t is not null and t->>'member_id' = m.id::text then t->>'topic_id' end,
    'card', case when c.game_id is not null then jsonb_build_object('cells',to_jsonb(c.cells),'locked',c.locked) end,
    'my_lines', case when c.locked then _bingo_lines(c.cells, called) else 0 end,
    'my_flag', f,
    'my_shared', exists(select 1 from bingo_events where game_id=g.id and member_id=m.id and not undone));
end $$;

create function bingo_save_card(p_code text, p_token text, p_cells text[]) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g bingo_games := _bingo_current(m.event_id); valid text[]; x text;
begin
  if g.id is null or g.status <> 'picking' then perform _err('NOT_PICKING'); end if;
  if coalesce(array_length(p_cells,1),0) <> 16 then perform _err('BAD_CARD'); end if;
  select array_agg(v->>'id') into valid from jsonb_array_elements(g.topics) v;
  foreach x in array p_cells loop
    if coalesce(x,'') <> '' and not (x = any(valid)) then perform _err('BAD_TOPIC'); end if;
  end loop;
  if (select count(*) from unnest(p_cells) u where coalesce(u,'')<>'') <> (select count(distinct u) from unnest(p_cells) u where coalesce(u,'')<>'') then perform _err('DUP_TOPIC'); end if;
  if exists(select 1 from bingo_cards where game_id=g.id and member_id=m.id and locked) then perform _err('LOCKED'); end if;
  insert into bingo_cards(game_id,member_id,cells) values(g.id,m.id,array(select coalesce(u,'') from unnest(p_cells) u))
    on conflict(game_id,member_id) do update set cells=excluded.cells, updated_at=now();
  return jsonb_build_object('ok',true);
end $$;

create function bingo_lock_card(p_code text, p_token text, p_cells text[]) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g bingo_games := _bingo_current(m.event_id);
begin
  perform bingo_save_card(p_code,p_token,p_cells);
  if (select count(distinct u) from unnest(p_cells) u where coalesce(u,'')<>'') <> 16 then perform _err('INCOMPLETE'); end if;
  update bingo_cards set locked=true, locked_at=now() where game_id=g.id and member_id=m.id;
  perform _bump(m.event_id,'bingo');
  return jsonb_build_object('ok',true);
end $$;

create function bingo_set_flag(p_code text, p_token text, p_flag text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g bingo_games := _bingo_current(m.event_id);
begin
  if g.id is null then perform _err('NO_GAME'); end if;
  if p_flag is null or p_flag='' then update bingo_flags set flag=null where game_id=g.id and member_id=m.id;
  else insert into bingo_flags values(g.id,m.id,p_flag) on conflict(game_id,member_id) do update set flag=excluded.flag; end if;
  perform _bump(m.event_id,'bingo');
end $$;

create function bingo_choose(p_code text, p_token text, p_topic text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g bingo_games := _bingo_current(m.event_id); c bingo_cards;
begin
  if g.id is null or g.turn is null or g.turn->>'member_id' <> m.id::text then perform _err('NOT_YOUR_TURN'); end if;
  if g.turn->>'state' = 'sharing' then perform _err('ALREADY_SHARING'); end if;
  if not exists(select 1 from jsonb_array_elements(g.topics) v where v->>'id'=p_topic) then perform _err('BAD_TOPIC'); end if;
  select * into c from bingo_cards where game_id=g.id and member_id=m.id;
  if g.status='playing' and c.locked and not (p_topic = any(c.cells)) then perform _err('NOT_ON_CARD'); end if;
  update bingo_games set turn = turn || jsonb_build_object('topic_id',p_topic,'state','chosen'), version=version+1 where id=g.id;
  perform _bump(m.event_id,'bingo');
end $$;

create function bingo_skip(p_code text, p_token text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g bingo_games := _bingo_current(m.event_id);
begin
  if g.id is null or g.turn is null or g.turn->>'member_id' <> m.id::text then perform _err('NOT_YOUR_TURN'); end if;
  insert into bingo_flags values(g.id,m.id,'later') on conflict(game_id,member_id) do update set flag='later';
  update bingo_games set turn=null, version=version+1 where id=g.id;
  perform _bump(m.event_id,'bingo');
end $$;

-- ===== HOST BINGO =====
create function host_bingo_new(p_code text, p_key text, p_topics jsonb, p_threshold int, p_seconds int, p_awards jsonb, p_test boolean default false)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games; cur bingo_games := _bingo_current(e.id);
begin
  if cur.id is not null and cur.status in ('playing','settled') then perform _err('GAME_RUNNING'); end if;
  insert into bingo_games(event_id,topics,threshold,seconds,award_names,is_test,label)
   values(e.id,coalesce(p_topics,'[]'),coalesce(p_threshold,20),coalesce(p_seconds,20),coalesce(p_awards,'["青春快手獎","回憶達人獎","通識賓果王"]'),coalesce(p_test,false),
     case when p_test then '回憶賓果（試玩）' else '回憶賓果' end)
   returning * into g;
  update events set bingo_game_id=g.id where id=e.id;
  perform _bump(e.id,'bingo');
  return jsonb_build_object('id',g.id);
end $$;

create function host_bingo_config(p_code text, p_key text, p_topics jsonb, p_threshold int, p_seconds int, p_awards jsonb) returns void
language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games := _bingo_current(e.id);
begin
  if g.id is null then perform _err('NO_GAME'); end if;
  if g.status <> 'prep' then
    -- after picking opened, only seconds and award names may change
    update bingo_games set seconds=coalesce(p_seconds,seconds), award_names=coalesce(p_awards,award_names), version=version+1 where id=g.id;
  else
    update bingo_games set topics=coalesce(p_topics,topics), threshold=coalesce(p_threshold,threshold), seconds=coalesce(p_seconds,seconds),
      award_names=coalesce(p_awards,award_names), version=version+1 where id=g.id;
  end if;
  perform _bump(e.id,'bingo');
end $$;

create function host_bingo_phase(p_code text, p_key text, p_action text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games := _bingo_current(e.id); ntop int; called text[];
begin
  if g.id is null then perform _err('NO_GAME'); end if;
  select count(distinct v->>'title') into ntop from jsonb_array_elements(g.topics) v;
  if p_action='open' then
    if g.status <> 'prep' then perform _err('BAD_PHASE'); end if;
    if ntop < 16 or ntop <> jsonb_array_length(g.topics) then perform _err('TOPICS_INVALID'); end if;
    if g.threshold < 1 or g.threshold > ntop then perform _err('THRESHOLD_INVALID'); end if;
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

create function host_bingo_unlock(p_code text, p_key text, p_member uuid) returns void language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games := _bingo_current(e.id);
begin
  if g.status not in ('prep','picking') then perform _err('BAD_PHASE'); end if;
  update bingo_cards set locked=false, locked_at=null where game_id=g.id and member_id=p_member;
  perform _bump(e.id,'bingo');
end $$;

create function host_bingo_assign(p_code text, p_key text, p_member uuid) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games := _bingo_current(e.id); mid uuid := p_member; nick text;
begin
  if g.id is null or g.status not in ('playing','settled','free') then perform _err('BAD_PHASE'); end if;
  if g.paused then perform _err('PAUSED'); end if;
  if mid is null then
    select m.id into mid from members m
     where m.event_id=e.id and not m.revoked and m.last_seen > now() - interval '90 seconds'
       and not exists(select 1 from bingo_events ev where ev.game_id=g.id and ev.member_id=m.id and not ev.undone)
       and not exists(select 1 from bingo_flags f where f.game_id=g.id and f.member_id=m.id and f.flag='listener')
     order by exists(select 1 from bingo_flags f where f.game_id=g.id and f.member_id=m.id and f.flag='later'), random() limit 1;
    if mid is null then perform _err('NO_CANDIDATE'); end if;
  end if;
  select nickname into nick from members where id=mid and event_id=e.id;
  if nick is null then perform _err('NOT_FOUND'); end if;
  update bingo_flags set flag=null where game_id=g.id and member_id=mid and flag='later';
  update bingo_games set turn=jsonb_build_object('member_id',mid,'nick',nick,'state','assigned'), version=version+1 where id=g.id;
  perform _bump(e.id,'bingo');
  return jsonb_build_object('member_id',mid,'nick',nick);
end $$;

create function host_bingo_turn(p_code text, p_key text, p_action text, p_topic text default null) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games := _bingo_current(e.id);
begin
  if g.id is null or g.turn is null then perform _err('NO_TURN'); end if;
  if p_action='choose_for' then
    if not exists(select 1 from jsonb_array_elements(g.topics) v where v->>'id'=p_topic) then perform _err('BAD_TOPIC'); end if;
    update bingo_games set turn=turn || jsonb_build_object('topic_id',p_topic,'state','chosen'), version=version+1 where id=g.id;
  elsif p_action='start' then
    if g.turn->>'topic_id' is null then perform _err('NO_CHOICE'); end if;
    update bingo_games set turn=turn || jsonb_build_object('state','sharing','deadline',now()+make_interval(secs=>g.seconds)), version=version+1 where id=g.id;
  elsif p_action='cancel_choice' then
    update bingo_games set turn=(turn - 'topic_id' - 'deadline') || '{"state":"assigned"}', version=version+1 where id=g.id;
  elsif p_action='skip' then
    insert into bingo_flags values(g.id,(g.turn->>'member_id')::uuid,'later') on conflict(game_id,member_id) do update set flag='later';
    update bingo_games set turn=null, version=version+1 where id=g.id;
  elsif p_action='extend' then
    update bingo_games set turn=turn || jsonb_build_object('deadline',greatest(now(),coalesce((turn->>'deadline')::timestamptz,now()))+interval '10 seconds'), version=version+1 where id=g.id;
  else perform _err('BAD_ACTION'); end if;
  perform _bump(e.id,'bingo');
  return jsonb_build_object('ok',true);
end $$;

create function host_bingo_confirm(p_code text, p_key text, p_op text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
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
    if array_length(called,1) >= g.threshold then
      update bingo_games set status='settled',
        settle=_bingo_compute(g.id, called) || jsonb_build_object('early',false,'trigger_event',eid,'at',now()) where id=g.id;
    end if;
  end if;
  perform _bump(e.id,'bingo');
  return jsonb_build_object('event',eid,'new',newd,'phase',ph);
end $$;

create function host_bingo_undo(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games; ev bingo_events;
begin
  select b.* into g from bingo_games b where b.id=e.bingo_game_id for update;
  select * into ev from bingo_events where game_id=g.id and not undone order by id desc limit 1;
  if ev.id is null then perform _err('NOTHING'); end if;
  update bingo_events set undone=true where id=ev.id;
  if g.settle is not null and (g.settle->>'trigger_event')::bigint = ev.id then
    update bingo_games set status='playing', settle=null where id=g.id;
  end if;
  update bingo_games set version=version+1 where id=g.id;
  perform _bump(e.id,'bingo');
  return jsonb_build_object('undone',ev.id,'topic_id',ev.topic_id);
end $$;

create function host_bingo_detail(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g bingo_games := _bingo_current(e.id); called text[];
begin
  if g.id is null then return null; end if;
  called := _bingo_called(g.id);
  return _bingo_public(g) || jsonb_build_object('turn_full',g.turn,
   'players',coalesce((select jsonb_agg(jsonb_build_object('member_id',m.id,'nick',m.nickname,'seq',m.seq,
      'online', m.last_seen > now()-interval '90 seconds',
      'locked', coalesce(c.locked,false), 'filled', coalesce((select count(*) from unnest(c.cells) u where u<>''),0),
      'flag', f.flag, 'shared', exists(select 1 from bingo_events ev where ev.game_id=g.id and ev.member_id=m.id and not ev.undone),
      'lines', case when c.locked then _bingo_lines(c.cells, called) else 0 end,
      'hits', case when c.locked then (select count(*) from unnest(c.cells) x where x=any(called)) else 0 end,
      'card', to_jsonb(c.cells)) order by m.seq)
     from members m left join bingo_cards c on c.member_id=m.id and c.game_id=g.id
     left join bingo_flags f on f.member_id=m.id and f.game_id=g.id
     where m.event_id=e.id and not m.revoked),'[]'),
   'events',coalesce((select jsonb_agg(jsonb_build_object('id',ev.id,'nick',m.nickname,'topic_id',ev.topic_id,'phase',ev.phase,'undone',ev.undone,'at',ev.created_at) order by ev.id)
     from bingo_events ev left join members m on m.id=ev.member_id where ev.game_id=g.id),'[]'),
   'settle_full', g.settle);
end $$;
