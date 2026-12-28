-- 第 7 題「自由分享」：自己下標題、同一個人可以投很多則（不用 DROP：新增 wall_submit2）
alter table wall_posts add column if not exists title text;
alter table wall_questions add column if not exists free boolean not null default false;

insert into wall_questions(event_id,ord,title,prompt,min_len,max_len,active,free)
select e.id, 6, '自由分享', '想分享什麼都可以，自己下一個標題，想寫幾則就寫幾則', 1, 300, true, true
  from events e where e.code='shiguang' and not exists (select 1 from wall_questions w where w.event_id=e.id and w.free);

create or replace function wall_questions_list(p_code text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'prompt',prompt,'min_len',min_len,'max_len',max_len,'active',active,'free',free) order by ord)
    from wall_questions where event_id=e.id),'[]');
end $$;

create or replace function _wall_row(p wall_posts, me uuid) returns jsonb language sql stable security definer set search_path=public,extensions as $$
  select jsonb_build_object('id',p.id,'question_id',p.question_id,'title',p.title,'body',p.body,'pinned',p.pinned,'photo',p.photo_path,'thumb',p.photo_thumb,'w',p.photo_w,'h',p.photo_h,'at',coalesce(p.approved_at,p.created_at),
    'mine', p.member_id=me,
    'nick', case when p.show_nick then (select nickname from members where id=p.member_id) end,
    'counts', jsonb_build_object(
      'same',(select count(*) from wall_reactions r where r.post_id=p.id and kind='same'),
      'laugh',(select count(*) from wall_reactions r where r.post_id=p.id and kind='laugh'),
      'miss',(select count(*) from wall_reactions r where r.post_id=p.id and kind='miss'),
      'there',(select count(*) from wall_reactions r where r.post_id=p.id and kind='there')),
    'mine_reaction',(select kind from wall_reactions r where r.post_id=p.id and r.member_id=me))
$$;

create or replace function wall_mine(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'question_id',question_id,'title',title,'body',body,'status',status,
     'photo',photo_path,'thumb',photo_thumb,'w',photo_w,'h',photo_h,'show_nick',show_nick,
     'allow_screen',allow_screen,'allow_book',allow_book,'at',updated_at) order by created_at desc)
    from wall_posts where member_id=m.id and status<>'withdrawn'),'[]');
end $$;

create or replace function host_wall_list(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'question_id',p.question_id,'title',p.title,'body',p.body,'status',p.status,'photo',p.photo_path,'thumb',p.photo_thumb,'pinned',p.pinned,
     'allow_screen',p.allow_screen,'allow_book',p.allow_book,'at',p.updated_at) order by (p.status='pending') desc, p.updated_at desc)
     from wall_posts p where p.event_id=e.id and p.status<>'withdrawn'),'[]');
end $$;

create or replace function wall_submit2(p_code text, p_token text, p_question uuid, p_body text, p_screen boolean, p_book boolean,
  p_post uuid default null, p_photo jsonb default null, p_nick boolean default false, p_title text default null) returns jsonb
language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); q wall_questions; b text := btrim(coalesce(p_body,'')); e events; pid uuid; op wall_posts;
  rm boolean := coalesce((p_photo->>'remove')::boolean,false);
  ph text := nullif(p_photo->>'path',''); th text := nullif(p_photo->>'thumb',''); pre text;
  fph text; fth text; fw int; fh int; tt text := nullif(btrim(coalesce(p_title,'')),'');
begin
  select * into e from events where id=m.event_id;
  if coalesce(e.sections->>'wall','open') <> 'open' then perform _err('CLOSED'); end if;
  select * into q from wall_questions where id=p_question and event_id=m.event_id;
  if not found then perform _err('BAD_QUESTION'); end if;
  if q.free then
    if tt is null or char_length(tt) > 20 then perform _err('BAD_TITLE'); end if;
  else tt := null; end if;
  pre := m.event_id::text || '/' || m.id::text || '/';
  if ph is not null and (left(ph, length(pre)) <> pre or th is null or left(th, length(pre)) <> pre) then perform _err('BAD_PHOTO'); end if;
  if p_post is not null then
    select * into op from wall_posts where id=p_post and member_id=m.id and status<>'withdrawn';
    if op.id is null then perform _err('NOT_FOUND'); end if;
  end if;
  if ph is not null then fph := ph; fth := th; fw := nullif(p_photo->>'w','')::int; fh := nullif(p_photo->>'h','')::int;
  elsif rm then fph := null;
  else fph := op.photo_path; fth := op.photo_thumb; fw := op.photo_w; fh := op.photo_h; end if;
  if char_length(b) > q.max_len then perform _err('BAD_LENGTH'); end if;
  if fph is null and char_length(b) < greatest(q.min_len,1) then perform _err('BAD_LENGTH'); end if;
  if p_post is null then
    if not q.active then perform _err('BAD_QUESTION'); end if;
    if (select count(*) from wall_posts where member_id=m.id and created_at > now()-interval '1 minute') >= 10 then perform _err('RATE'); end if;
    insert into wall_posts(event_id,member_id,question_id,title,body,allow_screen,allow_book,show_nick,status,approved_at,photo_path,photo_thumb,photo_w,photo_h)
      values(m.event_id,m.id,q.id,tt,b,coalesce(p_screen,false),coalesce(p_book,false),coalesce(p_nick,false),
        case when fph is not null and e.photo_review then 'pending' else 'approved' end,
        case when fph is not null and e.photo_review then null else now() end,
        fph,fth,fw,fh) returning id into pid;
  else
    update wall_posts set title=tt, body=b, allow_screen=coalesce(p_screen,false), allow_book=coalesce(p_book,false), show_nick=coalesce(p_nick,false),
      photo_path=fph, photo_thumb=case when fph is null then null else fth end, photo_w=case when fph is null then null else fw end, photo_h=case when fph is null then null else fh end,
      status=case when ph is not null and e.photo_review and status='approved' then 'pending' else status end,
      updated_at=now()
      where id=op.id returning id into pid;
  end if;
  perform _bump(m.event_id,'wall');
  return jsonb_build_object('id',pid,'status',(select status from wall_posts where id=pid));
end $$;
grant execute on function wall_submit2(text,text,uuid,text,boolean,boolean,uuid,jsonb,boolean,text) to anon, authenticated;

create or replace function screen_state(p_code text, p_skey text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code); payload jsonb;
begin
  if e.screen_key <> coalesce(p_skey,'') then perform pg_sleep(0.5); perform _err('SCREEN_AUTH'); end if;
  if e.screen_mode='slides' then
    payload := jsonb_build_object(
      'photos',coalesce((select jsonb_agg(jsonb_build_object('id',id,'path',path,'w',w,'h',h,'year',year,'caption',caption,
          'nick',case when show_nick then (select nickname from members where id=p.member_id) end) order by approved_at)
          from photos p where event_id=e.id and status='approved' and allow_screen),'[]'),
      'wall',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'body',w.body,'q',coalesce(w.title,q.title),'photo',w.photo_path,'w',w.photo_w,'h',w.photo_h,'nick',case when w.show_nick then (select nickname from members where id=w.member_id) end) order by w.approved_at)
          from wall_posts w join wall_questions q on q.id=w.question_id where w.event_id=e.id and w.status='approved' and w.allow_screen),'[]'));
  elsif e.screen_mode='bingo' then payload := _bingo_public(_bingo_current(e.id));
  elsif e.screen_mode='quiz' then payload := _quiz_public(_quiz_current(e.id));
  elsif e.screen_mode in ('cloud','photo_call') then payload := _cloud_public(e);
  end if;
  return jsonb_build_object('mode',e.screen_mode,'opts',e.screen_opts,'name',e.name,'subtitle',e.subtitle,'date_text',e.date_text,
    'event_id',e.id,'payload',payload,'now',now());
end $$;
