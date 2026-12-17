create function host_login(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  return to_jsonb(e) - 'host_hash';
end $$;

create function host_event_update(p_code text, p_key text, p jsonb) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  update events set
    name=coalesce(nullif(p->>'name',''),name), subtitle=coalesce(p->>'subtitle',subtitle), date_text=coalesce(p->>'date_text',date_text),
    venue=coalesce(p->>'venue',venue), intro=coalesce(p->>'intro',intro),
    entry_code=coalesce(btrim(p->>'entry_code'),entry_code),
    sections=coalesce(p->'sections',sections), join_paused=coalesce((p->>'join_paused')::boolean,join_paused),
    cloud_question=case when exists(select 1 from cloud_words where event_id=e.id and not removed) then cloud_question else coalesce(nullif(p->>'cloud_question',''),cloud_question) end,
    screen_opts=coalesce(p->'screen_opts',screen_opts)
  where id=e.id returning * into e;
  perform _bump(e.id,'event');
  return to_jsonb(e) - 'host_hash';
end $$;

create function host_set_screen(p_code text, p_key text, p_mode text, p_opts jsonb default null) returns void language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  if p_mode not in ('title','slides','bingo','quiz','metime','cloud','photo_call','farewell') then perform _err('BAD_MODE'); end if;
  update events set screen_mode=p_mode, screen_opts=coalesce(p_opts,screen_opts) where id=e.id;
  perform _bump(e.id,'event');
end $$;

create function host_overview(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  return jsonb_build_object(
    'members',(select count(*) from members where event_id=e.id and not revoked),
    'online',(select count(*) from members where event_id=e.id and not revoked and last_seen > now()-interval '90 seconds'),
    'wall_pending',(select count(*) from wall_posts where event_id=e.id and status='pending'),
    'wall_approved',(select count(*) from wall_posts where event_id=e.id and status='approved'),
    'photo_pending',(select count(*) from photos where event_id=e.id and status='pending'),
    'photo_approved',(select count(*) from photos where event_id=e.id and status='approved'),
    'photo_reports',(select count(*) from photos where event_id=e.id and reports>0 and status='approved'),
    'cloud',(select count(*) from cloud_words where event_id=e.id and not removed));
end $$;

create function host_members(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'nick',nickname,'seq',seq,'revoked',revoked,
     'online', last_seen > now()-interval '90 seconds','joined',created_at) order by seq) from members where event_id=e.id),'[]');
end $$;

create function host_member_action(p_code text, p_key text, p_member uuid, p_action text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); rc text;
begin
  if p_action='recover' then
    rc := upper(substr(encode(extensions.gen_random_bytes(6),'hex'),1,6));
    update members set recover_hash=_hash(rc), recover_exp=now()+interval '15 minutes' where id=p_member and event_id=e.id;
    return jsonb_build_object('code',rc);
  elsif p_action='revoke' then
    update members set revoked=true where id=p_member and event_id=e.id;
  elsif p_action='restore' then
    update members set revoked=false where id=p_member and event_id=e.id;
  else perform _err('BAD_ACTION'); end if;
  perform _bump(e.id,'members');
  return jsonb_build_object('ok',true);
end $$;

create function host_wall_list(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  -- no author fields: reviewers see content only
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'question_id',p.question_id,'body',p.body,'status',p.status,'pinned',p.pinned,
     'allow_screen',p.allow_screen,'allow_book',p.allow_book,'at',p.updated_at) order by (p.status='pending') desc, p.updated_at desc)
     from wall_posts p where p.event_id=e.id and p.status<>'withdrawn'),'[]');
end $$;

create function host_wall_set(p_code text, p_key text, p_post uuid, p_status text, p_pinned boolean default null) returns void language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  update wall_posts set status=coalesce(p_status,status), pinned=coalesce(p_pinned,pinned),
    approved_at=case when p_status='approved' then now() when p_status is null then approved_at else null end
   where id=p_post and event_id=e.id and status<>'withdrawn';
  perform _bump(e.id,'wall');
end $$;

create function host_wall_questions_save(p_code text, p_key text, p_qs jsonb) returns void language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key); x jsonb; i int := 0;
begin
  for x in select * from jsonb_array_elements(p_qs) loop
    i := i + 1;
    if coalesce(x->>'id','') <> '' then
      update wall_questions set ord=i, title=x->>'title', prompt=x->>'prompt', active=coalesce((x->>'active')::boolean,true),
        max_len=coalesce((x->>'max_len')::int,max_len) where id=(x->>'id')::uuid and event_id=e.id;
    else
      insert into wall_questions(event_id,ord,title,prompt,active,max_len) values(e.id,i,x->>'title',x->>'prompt',coalesce((x->>'active')::boolean,true),coalesce((x->>'max_len')::int,300));
    end if;
  end loop;
  perform _bump(e.id,'wall');
end $$;

create function host_photo_list(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  return coalesce((select jsonb_agg(_photo_row(p) || jsonb_build_object('status',p.status,'reports',p.reports,'allow_screen',p.allow_screen,'allow_book',p.allow_book)
     order by (p.status='pending') desc, p.reports desc, p.created_at desc)
     from photos p where p.event_id=e.id and p.status not in ('withdrawn')),'[]');
end $$;

create function host_photo_set(p_code text, p_key text, p_id uuid, p_status text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  if p_status not in ('approved','rejected','removed','pending') then perform _err('BAD_STATUS'); end if;
  update photos set status=p_status, approved_at=case when p_status='approved' then now() else null end, reports=case when p_status='approved' then 0 else reports end
   where id=p_id and event_id=e.id and status<>'withdrawn';
  perform _bump(e.id,'album');
end $$;

create function host_cloud(p_code text, p_key text, p_action text, p_norm text default null) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  if p_action='lock' then update events set cloud_locked=true, cloud_seed=1+floor(random()*100000)::int where id=e.id;
  elsif p_action='unlock' then update events set cloud_locked=false, cloud_revealed=false where id=e.id;
  elsif p_action='reveal' then
    if not e.cloud_locked then perform _err('LOCK_FIRST'); end if;
    update events set cloud_revealed=true where id=e.id;
  elsif p_action='hide_reveal' then update events set cloud_revealed=false where id=e.id;
  elsif p_action='hide' then update cloud_words set hidden=true where event_id=e.id and norm=p_norm;
  elsif p_action='unhide' then update cloud_words set hidden=false where event_id=e.id and norm=p_norm;
  elsif p_action='reshuffle' then update events set cloud_seed=1+floor(random()*100000)::int where id=e.id;
  elsif p_action<>'list' then perform _err('BAD_ACTION'); end if;
  if p_action<>'list' then perform _bump(e.id,'cloud'); end if;
  select * into e from events where id=e.id;
  return _cloud_public(e) || jsonb_build_object('all',coalesce((select jsonb_agg(jsonb_build_object('w',w,'norm',norm,'n',n,'hidden',hidden) order by n desc)
     from (select min(word) w, norm, count(*) n, bool_and(hidden) hidden from cloud_words where event_id=e.id and not removed group by norm) t),'[]'),
     'words',coalesce((select jsonb_agg(jsonb_build_object('w',w,'n',n) order by n desc, w)
       from (select min(word) w, count(*) n from cloud_words where event_id=e.id and not hidden and not removed group by norm) t),'[]'));
end $$;

-- ===== SCREEN (read only, needs screen key) =====
create function screen_state(p_code text, p_skey text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code); payload jsonb;
begin
  if e.screen_key <> coalesce(p_skey,'') then perform pg_sleep(0.5); perform _err('SCREEN_AUTH'); end if;
  if e.screen_mode='slides' then
    payload := jsonb_build_object(
      'photos',coalesce((select jsonb_agg(jsonb_build_object('id',id,'path',path,'w',w,'h',h,'year',year,'caption',caption,
          'nick',case when show_nick then (select nickname from members where id=p.member_id) end) order by approved_at)
          from photos p where event_id=e.id and status='approved' and allow_screen),'[]'),
      'wall',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'body',w.body,'q',q.title) order by w.approved_at)
          from wall_posts w join wall_questions q on q.id=w.question_id where w.event_id=e.id and w.status='approved' and w.allow_screen),'[]'));
  elsif e.screen_mode='bingo' then payload := _bingo_public(_bingo_current(e.id));
  elsif e.screen_mode='quiz' then payload := _quiz_public(_quiz_current(e.id));
  elsif e.screen_mode in ('cloud','photo_call') then payload := _cloud_public(e);
  end if;
  return jsonb_build_object('mode',e.screen_mode,'opts',e.screen_opts,'name',e.name,'subtitle',e.subtitle,'date_text',e.date_text,
    'event_id',e.id,'payload',payload,'now',now());
end $$;

-- ===== MY PAGE =====
create function my_summary(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); bg bingo_games := _bingo_current(m.event_id); qg quiz_games := _quiz_current(m.event_id); me record; c bingo_cards;
begin
  if qg.id is not null then select * into me from _quiz_totals(qg) t where t.member_id=m.id; end if;
  if bg.id is not null then select * into c from bingo_cards where game_id=bg.id and member_id=m.id; end if;
  return jsonb_build_object('nickname',m.nickname,
    'wall',wall_mine(p_code,p_token),'photos',photo_mine(p_code,p_token),
    'word',(select word from cloud_words where member_id=m.id and not removed),
    'bingo', case when bg.id is not null then jsonb_build_object('status',bg.status,'locked',coalesce(c.locked,false),
       'lines', case when c.locked then _bingo_lines(c.cells, case when bg.settle is not null then array(select jsonb_array_elements_text(bg.settle->'called')) else _bingo_called(bg.id) end) else 0 end,
       'awards', case when bg.settle is not null then jsonb_build_object(
          'fast', exists(select 1 from jsonb_array_elements(bg.settle->'fast') x where x->>'member_id'=m.id::text),
          'master', exists(select 1 from jsonb_array_elements(bg.settle->'master') x where x->>'member_id'=m.id::text),
          'king', exists(select 1 from jsonb_array_elements(bg.settle->'king') x where x->>'member_id'=m.id::text)) end,
       'award_names', bg.award_names) end,
    'quiz', case when qg.id is not null then jsonb_build_object('total',coalesce(me.total,0),'rank',me.rnk,'status',qg.status) end);
end $$;

-- lock down helpers
do $$
declare r record;
begin
  for r in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' loop
    if left(r.proname,1)='_' then
      execute format('revoke all on function %s from public, anon, authenticated', r.sig);
    end if;
  end loop;
end $$;

-- 入場碼可留空：留空時只需輸入綽號
create or replace function join_event(p_code text, p_entry text, p_nick text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code); nick text := btrim(coalesce(p_nick,'')); tok text; m members;
begin
  if e.join_paused then perform _err('JOIN_PAUSED'); end if;
  if coalesce(e.entry_code,'') <> '' and upper(btrim(coalesce(p_entry,''))) <> upper(e.entry_code) then perform pg_sleep(0.7); perform _err('BAD_ENTRY'); end if;
  if char_length(nick) < 1 or char_length(nick) > 12 then perform _err('BAD_NICK'); end if;
  if exists(select 1 from members where event_id=e.id and nick_norm=lower(nick)) then perform _err('NICK_TAKEN'); end if;
  if (select count(*) from members where event_id=e.id and created_at > now()-interval '1 minute') > 60 then perform _err('RATE'); end if;
  tok := encode(extensions.gen_random_bytes(24),'hex');
  insert into members(event_id,nickname,nick_norm,token_hash) values(e.id,nick,lower(nick),_hash(tok)) returning * into m;
  perform _bump(e.id,'members');
  return jsonb_build_object('token',tok,'member_id',m.id,'nickname',m.nickname,'event_id',e.id);
end $$;
create or replace function event_info(p_code text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code);
begin
  return jsonb_build_object('id',e.id,'code',e.code,'name',e.name,'subtitle',e.subtitle,'date_text',e.date_text,
    'venue',e.venue,'intro',e.intro,'sections',e.sections,'join_paused',e.join_paused,'screen_mode',e.screen_mode,
    'cloud_question',e.cloud_question,'needs_entry', coalesce(e.entry_code,'')<>'','now',now());
end $$;
