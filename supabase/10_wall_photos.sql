-- 合併留言牆與相簿：留言可附一張照片
alter table wall_posts add column if not exists photo_path text, add column if not exists photo_thumb text,
  add column if not exists photo_w int, add column if not exists photo_h int;
alter table events add column if not exists photo_review boolean not null default false;

drop function if exists wall_submit(text,text,uuid,text,boolean,boolean,uuid);
create or replace function wall_submit(p_code text, p_token text, p_question uuid, p_body text, p_screen boolean, p_book boolean, p_post uuid default null, p_photo jsonb default null)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); q wall_questions; b text := btrim(coalesce(p_body,'')); e events; pid uuid;
  ph text := nullif(p_photo->>'path',''); th text := nullif(p_photo->>'thumb',''); pre text;
begin
  select * into e from events where id=m.event_id;
  if coalesce(e.sections->>'wall','open') <> 'open' then perform _err('CLOSED'); end if;
  select * into q from wall_questions where id=p_question and event_id=m.event_id;
  if not found then perform _err('BAD_QUESTION'); end if;
  pre := m.event_id::text || '/' || m.id::text || '/';
  if ph is not null and (left(ph, length(pre)) <> pre or th is null or left(th, length(pre)) <> pre) then perform _err('BAD_PHOTO'); end if;
  if char_length(b) > q.max_len then perform _err('BAD_LENGTH'); end if;
  if ph is null and char_length(b) < greatest(q.min_len,1) then perform _err('BAD_LENGTH'); end if;
  if p_post is null then
    if not q.active then perform _err('BAD_QUESTION'); end if;
    if (select count(*) from wall_posts where member_id=m.id and created_at > now()-interval '1 minute') >= 8 then perform _err('RATE'); end if;
    insert into wall_posts(event_id,member_id,question_id,body,allow_screen,allow_book,status,approved_at,photo_path,photo_thumb,photo_w,photo_h)
      values(m.event_id,m.id,q.id,b,coalesce(p_screen,false),coalesce(p_book,false),
        case when ph is not null and e.photo_review then 'pending' else 'approved' end,
        case when ph is not null and e.photo_review then null else now() end,
        ph,th,nullif(p_photo->>'w','')::int,nullif(p_photo->>'h','')::int) returning id into pid;
  else
    update wall_posts set body=b, allow_screen=coalesce(p_screen,false), allow_book=coalesce(p_book,false), updated_at=now()
      where id=p_post and member_id=m.id and status<>'withdrawn' and (photo_path is not null or char_length(b) >= 1) returning id into pid;
    if pid is null then perform _err('NOT_FOUND'); end if;
  end if;
  perform _bump(m.event_id,'wall');
  return jsonb_build_object('id',pid,'status',(select status from wall_posts where id=pid));
end $$;

create or replace function _wall_row(p wall_posts, me uuid) returns jsonb language sql stable security definer set search_path=public,extensions as $$
  select jsonb_build_object('id',p.id,'question_id',p.question_id,'body',p.body,'pinned',p.pinned,'photo',p.photo_path,'thumb',p.photo_thumb,'w',p.photo_w,'h',p.photo_h,'at',coalesce(p.approved_at,p.created_at),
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
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'question_id',question_id,'body',body,'status',status,'thumb',photo_thumb,
     'allow_screen',allow_screen,'allow_book',allow_book,'at',updated_at) order by created_at desc)
    from wall_posts where member_id=m.id and status<>'withdrawn'),'[]');
end $$;

create or replace function host_wall_list(p_code text, p_key text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  -- no author fields: reviewers see content only
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'question_id',p.question_id,'body',p.body,'status',p.status,'photo',p.photo_path,'thumb',p.photo_thumb,'pinned',p.pinned,
     'allow_screen',p.allow_screen,'allow_book',p.allow_book,'at',p.updated_at) order by (p.status='pending') desc, p.updated_at desc)
     from wall_posts p where p.event_id=e.id and p.status<>'withdrawn'),'[]');
end $$;

create or replace function screen_state(p_code text, p_skey text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code); payload jsonb;
begin
  if e.screen_key <> coalesce(p_skey,'') then perform pg_sleep(0.5); perform _err('SCREEN_AUTH'); end if;
  if e.screen_mode='slides' then
    payload := jsonb_build_object(
      'photos',coalesce((select jsonb_agg(jsonb_build_object('id',id,'path',path,'w',w,'h',h,'year',year,'caption',caption,
          'nick',case when show_nick then (select nickname from members where id=p.member_id) end) order by approved_at)
          from photos p where event_id=e.id and status='approved' and allow_screen),'[]'),
      'wall',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'body',w.body,'q',q.title,'photo',w.photo_path,'w',w.photo_w,'h',w.photo_h) order by w.approved_at)
          from wall_posts w join wall_questions q on q.id=w.question_id where w.event_id=e.id and w.status='approved' and w.allow_screen),'[]'));
  elsif e.screen_mode='bingo' then payload := _bingo_public(_bingo_current(e.id));
  elsif e.screen_mode='quiz' then payload := _quiz_public(_quiz_current(e.id));
  elsif e.screen_mode in ('cloud','photo_call') then payload := _cloud_public(e);
  end if;
  return jsonb_build_object('mode',e.screen_mode,'opts',e.screen_opts,'name',e.name,'subtitle',e.subtitle,'date_text',e.date_text,
    'event_id',e.id,'payload',payload,'now',now());
end $$;

insert into wall_questions(event_id,ord,title,prompt,min_len,max_len,active)
select id, 0, '被定格的青春', '放一張當年的照片，說說那一天', 0, 300, true from events where code='shiguang'
  and not exists(select 1 from wall_questions q where q.event_id=events.id and q.title='被定格的青春');
