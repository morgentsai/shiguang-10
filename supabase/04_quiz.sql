create table quiz_questions(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  qkey text not null,
  ord int not null default 0,
  usage text not null default 'main' check (usage in ('practice','main','reserve')),
  qtype text not null default 'single' check (qtype in ('single','boolean')),
  prompt text not null,
  options jsonb not null,
  correct text not null,
  seconds int not null default 15 check (seconds between 5 and 120),
  story text not null default '',
  image_url text not null default '',
  alt text not null default '',
  active boolean not null default true,
  archived boolean not null default false,
  unique(event_id,qkey)
);
create table quiz_games(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby','open','closed','revealed','ended')),
  sequence jsonb not null default '[]',   -- array of question snapshots (incl. correct)
  idx int not null default -1,
  opened_at timestamptz, deadline timestamptz,
  paused_at timestamptz, paused_secs numeric not null default 0,
  voided jsonb not null default '[]',
  streak_bonus boolean not null default false,
  is_test boolean not null default false,
  version int not null default 0,
  created_at timestamptz not null default now()
);
create table quiz_players(
  game_id uuid not null references quiz_games(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  joined_idx int not null default -1,
  primary key(game_id,member_id)
);
create table quiz_answers(
  game_id uuid not null references quiz_games(id) on delete cascade,
  qkey text not null,
  member_id uuid not null references members(id) on delete cascade,
  choice text not null,
  elapsed numeric not null,
  correct boolean not null,
  points int not null,
  created_at timestamptz not null default now(),
  primary key(game_id,qkey,member_id)
);
alter table quiz_questions enable row level security;
alter table quiz_games enable row level security;
alter table quiz_players enable row level security;
alter table quiz_answers enable row level security;

create function _quiz_current(eid uuid) returns quiz_games language plpgsql security definer set search_path=public,extensions as $$
declare g quiz_games;
begin select q.* into g from quiz_games q join events e on e.quiz_game_id=q.id where e.id=eid; return g; end $$;

-- totals with streak bonus, excluding voided and practice
create function _quiz_totals(g quiz_games) returns table(member_id uuid, nick text, seq bigint, total int, rnk bigint) language plpgsql stable security definer set search_path=public,extensions as $$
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
  select t.member_id, m.nickname, m.seq, coalesce(t.total,0), rank() over (order by coalesce(t.total,0) desc)
    from quiz_players p join members m on m.id=p.member_id left join tot t on t.member_id=p.member_id
   where p.game_id=g.id;
end $$;

create function _quiz_public(g quiz_games) returns jsonb language plpgsql stable security definer set search_path=public,extensions as $$
declare q jsonb; n int; main_n int; cur_i int; out jsonb; showq jsonb;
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
        'dist',(select coalesce(jsonb_object_agg(choice,c),'{}') from (select choice,count(*) c from quiz_answers where game_id=g.id and qkey=q->>'qkey' group by choice) d));
    end if;
  end if;
  out := jsonb_build_object('id',g.id,'status',g.status,'idx',g.idx,'total_q',n,'main_q',main_n,'is_test',g.is_test,
    'paused', g.paused_at is not null, 'deadline', g.deadline, 'opened_at', g.opened_at, 'now', now(),
    'question', showq, 'streak_bonus', g.streak_bonus,
    'players',(select count(*) from quiz_players where game_id=g.id),
    'answered', case when q is not null then (select count(*) from quiz_answers where game_id=g.id and qkey=q->>'qkey') else 0 end,
    'has_next', g.idx + 1 < n,
    'top', case when g.status in ('revealed','ended','lobby') and g.idx >= 0 then
      (select coalesce(jsonb_agg(jsonb_build_object('nick',nick,'total',total,'rank',rnk) order by rnk, seq),'[]') from _quiz_totals(g) where rnk <= 5 and total > 0) end);
  return out;
end $$;

create function quiz_state(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games := _quiz_current(m.event_id); q jsonb; a quiz_answers; me record; joined boolean;
begin
  if g.id is null then return null; end if;
  joined := exists(select 1 from quiz_players where game_id=g.id and member_id=m.id);
  if g.idx >= 0 and g.idx < jsonb_array_length(g.sequence) then q := g.sequence->g.idx;
    select * into a from quiz_answers where game_id=g.id and qkey=q->>'qkey' and member_id=m.id; end if;
  select * into me from _quiz_totals(g) t where t.member_id=m.id;
  return _quiz_public(g) || jsonb_build_object('joined',joined,
    'my_answer', case when a.game_id is not null then jsonb_build_object('choice',a.choice,
         'correct', case when g.status in ('revealed','ended') then a.correct end,
         'points', case when g.status in ('revealed','ended') then a.points end) end,
    'my_total', coalesce(me.total,0), 'my_rank', me.rnk,
    'can_answer', joined and g.status='open' and g.paused_at is null and a.game_id is null
       and (select joined_idx from quiz_players where game_id=g.id and member_id=m.id) < g.idx + 1);
end $$;

create function quiz_join(p_code text, p_token text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games := _quiz_current(m.event_id);
begin
  if g.id is null or g.status='ended' then perform _err('NO_GAME'); end if;
  insert into quiz_players(game_id,member_id,joined_idx) values(g.id,m.id, case when g.status in ('open','closed') then g.idx+1 else g.idx end)
   on conflict do nothing;
  perform _bump(m.event_id,'quiz');
end $$;

create function quiz_answer(p_code text, p_token text, p_choice text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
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
  perform _bump(m.event_id,'quiz');
  return jsonb_build_object('choice',p_choice);
end $$;

-- ===== HOST QUIZ =====
create function host_quiz_bank(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('qkey',qkey,'usage',usage,'qtype',qtype,'prompt',prompt,'options',options,'correct',correct,
     'seconds',seconds,'story',story,'image_url',image_url,'alt',alt,'active',active) order by ord) from quiz_questions where event_id=e.id and not archived),'[]');
end $$;

create function host_quiz_save_bank(p_code text, p_key text, p_bank jsonb) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); x jsonb; i int := 0; g quiz_games := _quiz_current(e.id); errs jsonb := '[]';
begin
  if g.id is not null and g.status in ('open','closed','revealed') then perform _err('GAME_RUNNING'); end if;
  for x in select * from jsonb_array_elements(p_bank) loop
    i := i + 1;
    if coalesce(x->>'qkey','')='' or coalesce(btrim(x->>'prompt'),'')='' then errs := errs || jsonb_build_object('row',i,'msg','缺少題號或題幹'); continue; end if;
    if jsonb_array_length(coalesce(x->'options','[]')) < 2 then errs := errs || jsonb_build_object('row',i,'msg','至少兩個選項'); continue; end if;
    if not exists(select 1 from jsonb_array_elements(x->'options') o where o->>'id' = x->>'correct') then errs := errs || jsonb_build_object('row',i,'msg','正解不在選項中'); continue; end if;
    if coalesce((x->>'seconds')::int,15) not between 5 and 120 then errs := errs || jsonb_build_object('row',i,'msg','秒數需在 5–120'); continue; end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_bank) el group by el->>'qkey' having count(*)>1) then
    errs := errs || jsonb_build_object('row',0,'msg','題號重複'); end if;
  if jsonb_array_length(errs) > 0 then return jsonb_build_object('ok',false,'errors',errs); end if;
  update quiz_questions set archived=true where event_id=e.id;
  i := 0;
  for x in select * from jsonb_array_elements(p_bank) loop
    i := i + 1;
    insert into quiz_questions(event_id,qkey,ord,usage,qtype,prompt,options,correct,seconds,story,image_url,alt,active)
    values(e.id,x->>'qkey',i,coalesce(nullif(x->>'usage',''),'main'),coalesce(nullif(x->>'qtype',''),'single'),x->>'prompt',x->'options',x->>'correct',
      coalesce((x->>'seconds')::int,15),coalesce(x->>'story',''),coalesce(x->>'image_url',''),coalesce(x->>'alt',''),coalesce((x->>'active')::boolean,true))
    on conflict(event_id,qkey) do update set ord=excluded.ord, usage=excluded.usage, qtype=excluded.qtype, prompt=excluded.prompt, options=excluded.options,
      correct=excluded.correct, seconds=excluded.seconds, story=excluded.story, image_url=excluded.image_url, alt=excluded.alt, active=excluded.active, archived=false;
  end loop;
  return jsonb_build_object('ok',true,'count',i);
end $$;

create function host_quiz_new(p_code text, p_key text, p_streak boolean, p_test boolean default false) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g quiz_games := _quiz_current(e.id); seqj jsonb; nid uuid;
begin
  if g.id is not null and g.status in ('open','closed','revealed') then perform _err('GAME_RUNNING'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('qkey',qkey,'usage',usage,'qtype',qtype,'prompt',prompt,'options',options,'correct',correct,
     'seconds',seconds,'story',story,'image_url',image_url,'alt',alt) order by case usage when 'practice' then 0 else 1 end, ord),'[]')
    into seqj from quiz_questions where event_id=e.id and active and not archived and usage in ('practice','main');
  if not exists(select 1 from jsonb_array_elements(seqj) x where x->>'usage'='main') then perform _err('NO_MAIN_QUESTION'); end if;
  insert into quiz_games(event_id,sequence,streak_bonus,is_test) values(e.id,seqj,coalesce(p_streak,false),coalesce(p_test,false)) returning id into nid;
  update events set quiz_game_id=nid where id=e.id;
  perform _bump(e.id,'quiz');
  return jsonb_build_object('id',nid,'count',jsonb_array_length(seqj));
end $$;

create function host_quiz_action(p_code text, p_key text, p_action text, p_arg text default null) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g quiz_games; q jsonb; rq jsonb;
begin
  select qg.* into g from quiz_games qg where qg.id=e.quiz_game_id for update;
  if g.id is null then perform _err('NO_GAME'); end if;
  if p_action='next' then
    if g.status not in ('lobby','revealed') then perform _err('BAD_PHASE'); end if;
    if g.idx + 1 >= jsonb_array_length(g.sequence) then perform _err('NO_MORE'); end if;
    q := g.sequence->(g.idx+1);
    update quiz_games set idx=idx+1, status='open', opened_at=clock_timestamp(), paused_secs=0, paused_at=null,
      deadline=clock_timestamp()+make_interval(secs=>(q->>'seconds')::int), version=version+1 where id=g.id;
  elsif p_action='close' then
    if g.status <> 'open' then perform _err('BAD_PHASE'); end if;
    update quiz_games set status='closed', paused_at=null, version=version+1 where id=g.id;
  elsif p_action='reveal' then
    if g.status not in ('open','closed') then perform _err('BAD_PHASE'); end if;
    update quiz_games set status='revealed', paused_at=null, version=version+1 where id=g.id;
  elsif p_action='pause' then
    if g.status <> 'open' then perform _err('BAD_PHASE'); end if;
    if g.paused_at is null then update quiz_games set paused_at=clock_timestamp(), version=version+1 where id=g.id;
    else update quiz_games set paused_secs=paused_secs+extract(epoch from clock_timestamp()-paused_at),
           deadline=deadline+(clock_timestamp()-paused_at), paused_at=null, version=version+1 where id=g.id; end if;
  elsif p_action='void' then
    q := g.sequence->g.idx;
    if q is null then perform _err('NO_QUESTION'); end if;
    update quiz_games set voided = case when voided ? (q->>'qkey') then voided else voided || to_jsonb(q->>'qkey') end,
      status = case when status='open' or status='closed' then 'revealed' else status end, version=version+1 where id=g.id;
  elsif p_action='use_reserve' then
    -- insert a reserve question right after current idx
    select jsonb_build_object('qkey',qkey,'usage','main','qtype',qtype,'prompt',prompt,'options',options,'correct',correct,
     'seconds',seconds,'story',story,'image_url',image_url,'alt',alt) into rq
     from quiz_questions where event_id=e.id and usage='reserve' and active and not archived and qkey=p_arg;
    if rq is null then perform _err('NOT_FOUND'); end if;
    if exists(select 1 from jsonb_array_elements(g.sequence) x where x->>'qkey'=p_arg) then perform _err('ALREADY_USED'); end if;
    update quiz_games set sequence = (
      select jsonb_agg(x order by o) from (
        select x, o::numeric o from jsonb_array_elements(g.sequence) with ordinality t(x,o)
        union all select rq, g.idx + 1.5) s), version=version+1 where id=g.id;
  elsif p_action='end' then
    update quiz_games set status='ended', paused_at=null, version=version+1 where id=g.id;
  else perform _err('BAD_ACTION'); end if;
  perform _bump(e.id,'quiz');
  return jsonb_build_object('ok',true);
end $$;

create function host_quiz_detail(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); g quiz_games := _quiz_current(e.id); q jsonb;
begin
  if g.id is null then return null; end if;
  if g.idx >= 0 then q := g.sequence->g.idx; end if;
  return _quiz_public(g) || jsonb_build_object('current_full', q, 'voided', g.voided,
    'sequence_titles',(select jsonb_agg(jsonb_build_object('qkey',x->>'qkey','usage',x->>'usage','prompt',x->>'prompt') order by o) from jsonb_array_elements(g.sequence) with ordinality t(x,o)),
    'standings',(select coalesce(jsonb_agg(jsonb_build_object('nick',nick,'total',total,'rank',rnk) order by rnk, seq),'[]') from _quiz_totals(g)),
    'dist_live', case when q is not null then (select coalesce(jsonb_object_agg(choice,c),'{}') from (select choice,count(*) c from quiz_answers where game_id=g.id and qkey=q->>'qkey' group by choice) d) end);
end $$;
