-- ===== WALL =====
create table wall_questions(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  ord int not null default 0,
  title text not null, prompt text not null,
  min_len int not null default 1, max_len int not null default 300,
  active boolean not null default true
);
create table wall_posts(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  question_id uuid not null references wall_questions(id),
  body text not null,
  allow_screen boolean not null default false,
  allow_book boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_at timestamptz
);
create table wall_reactions(
  post_id uuid not null references wall_posts(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  kind text check (kind in ('same','laugh','miss','there')),
  primary key(post_id, member_id)
);
alter table wall_questions enable row level security;
alter table wall_posts enable row level security;
alter table wall_reactions enable row level security;

create function wall_questions_list(p_code text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title,'prompt',prompt,'min_len',min_len,'max_len',max_len,'active',active) order by ord)
    from wall_questions where event_id=e.id),'[]');
end $$;

create function _wall_row(p wall_posts, me uuid) returns jsonb language sql stable security definer set search_path=public,extensions as $$
  select jsonb_build_object('id',p.id,'question_id',p.question_id,'body',p.body,'pinned',p.pinned,'at',coalesce(p.approved_at,p.created_at),
    'counts', jsonb_build_object(
      'same',(select count(*) from wall_reactions r where r.post_id=p.id and kind='same'),
      'laugh',(select count(*) from wall_reactions r where r.post_id=p.id and kind='laugh'),
      'miss',(select count(*) from wall_reactions r where r.post_id=p.id and kind='miss'),
      'there',(select count(*) from wall_reactions r where r.post_id=p.id and kind='there')),
    'mine_reaction',(select kind from wall_reactions r where r.post_id=p.id and r.member_id=me))
$$;

create function wall_list(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  return coalesce((select jsonb_agg(_wall_row(p, m.id) order by p.pinned desc, coalesce(p.approved_at,p.created_at) desc)
    from wall_posts p where p.event_id=m.event_id and p.status='approved'),'[]');
end $$;

create function wall_mine(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'question_id',question_id,'body',body,'status',status,
     'allow_screen',allow_screen,'allow_book',allow_book,'at',updated_at) order by created_at desc)
    from wall_posts where member_id=m.id and status<>'withdrawn'),'[]');
end $$;

create function wall_submit(p_code text, p_token text, p_question uuid, p_body text, p_screen boolean, p_book boolean, p_post uuid default null)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); q wall_questions; b text := btrim(coalesce(p_body,'')); e events; pid uuid;
begin
  select * into e from events where id=m.event_id;
  if coalesce(e.sections->>'wall','open') <> 'open' then perform _err('CLOSED'); end if;
  select * into q from wall_questions where id=p_question and event_id=m.event_id;
  if not found then perform _err('BAD_QUESTION'); end if;
  if char_length(b) < q.min_len or char_length(b) > q.max_len then perform _err('BAD_LENGTH'); end if;
  if p_post is null then
    if not q.active then perform _err('BAD_QUESTION'); end if;
    if (select count(*) from wall_posts where member_id=m.id and created_at > now()-interval '1 minute') >= 5 then perform _err('RATE'); end if;
    insert into wall_posts(event_id,member_id,question_id,body,allow_screen,allow_book)
      values(m.event_id,m.id,q.id,b,coalesce(p_screen,false),coalesce(p_book,false)) returning id into pid;
  else
    update wall_posts set body=b, allow_screen=coalesce(p_screen,false), allow_book=coalesce(p_book,false),
      status='pending', approved_at=null, updated_at=now()
      where id=p_post and member_id=m.id and status<>'withdrawn' returning id into pid;
    if pid is null then perform _err('NOT_FOUND'); end if;
  end if;
  perform _bump(m.event_id,'wall');
  return jsonb_build_object('id',pid,'status','pending');
end $$;

create function wall_withdraw(p_code text, p_token text, p_post uuid) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  update wall_posts set status='withdrawn', updated_at=now() where id=p_post and member_id=m.id;
  perform _bump(m.event_id,'wall');
end $$;

create function wall_react(p_code text, p_token text, p_post uuid, p_kind text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); p wall_posts;
begin
  select * into p from wall_posts where id=p_post and event_id=m.event_id and status='approved';
  if not found then perform _err('NOT_FOUND'); end if;
  if p_kind is null or p_kind='' then
    update wall_reactions set kind=null where post_id=p.id and member_id=m.id;
  else
    insert into wall_reactions(post_id,member_id,kind) values(p.id,m.id,p_kind)
      on conflict(post_id,member_id) do update set kind=excluded.kind;
  end if;
  return _wall_row(p, m.id);
end $$;

-- ===== ALBUM =====
create table photos(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  path text not null, thumb_path text not null,
  w int, h int,
  year int, category text not null default '其他', caption text not null default '',
  show_nick boolean not null default false,
  allow_screen boolean not null default false,
  allow_download boolean not null default false,
  allow_book boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn','removed')),
  reports int not null default 0,
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
alter table photos enable row level security;

create function photo_add(p_code text, p_token text, p jsonb) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); e events; pre text; pid uuid;
begin
  select * into e from events where id=m.event_id;
  if coalesce(e.sections->>'album','open') <> 'open' then perform _err('CLOSED'); end if;
  pre := m.event_id::text || '/' || m.id::text || '/';
  if left(p->>'path', length(pre)) <> pre or left(p->>'thumb_path', length(pre)) <> pre then perform _err('BAD_PATH'); end if;
  if (select count(*) from photos where member_id=m.id and status<>'withdrawn') >= 30 then perform _err('QUOTA'); end if;
  if exists(select 1 from photos where path=p->>'path') then
    select id into pid from photos where path=p->>'path';
    return jsonb_build_object('id',pid,'dup',true);
  end if;
  insert into photos(event_id,member_id,path,thumb_path,w,h,year,category,caption,show_nick,allow_screen,allow_download,allow_book)
  values(m.event_id,m.id,p->>'path',p->>'thumb_path',(p->>'w')::int,(p->>'h')::int,nullif(p->>'year','')::int,
    coalesce(nullif(p->>'category',''),'其他'), left(coalesce(p->>'caption',''),120),
    coalesce((p->>'show_nick')::boolean,false),coalesce((p->>'allow_screen')::boolean,false),
    coalesce((p->>'allow_download')::boolean,false),coalesce((p->>'allow_book')::boolean,false))
  returning id into pid;
  perform _bump(m.event_id,'album');
  return jsonb_build_object('id',pid);
end $$;

create function _photo_row(p photos) returns jsonb language sql stable security definer set search_path=public,extensions as $$
  select jsonb_build_object('id',p.id,'path',p.path,'thumb',p.thumb_path,'w',p.w,'h',p.h,'year',p.year,'category',p.category,
    'caption',p.caption,'nick',case when p.show_nick then (select nickname from members where id=p.member_id) end,
    'download',p.allow_download,'at',coalesce(p.approved_at,p.created_at))
$$;

create function photo_list(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  return coalesce((select jsonb_agg(_photo_row(p) order by coalesce(p.approved_at,p.created_at) desc)
    from photos p where p.event_id=m.event_id and p.status='approved'),'[]');
end $$;

create function photo_mine(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  return coalesce((select jsonb_agg(_photo_row(p) || jsonb_build_object('status',p.status) order by p.created_at desc)
    from photos p where p.member_id=m.id and p.status not in ('withdrawn')),'[]');
end $$;

create function photo_withdraw(p_code text, p_token text, p_id uuid) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  update photos set status='withdrawn' where id=p_id and member_id=m.id;
  perform _bump(m.event_id,'album');
end $$;

create function photo_report(p_code text, p_token text, p_id uuid) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  update photos set reports=reports+1 where id=p_id and event_id=m.event_id;
  perform _bump(m.event_id,'host');
end $$;

-- ===== CLOUD =====
create table cloud_words(
  event_id uuid not null references events(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  word text not null, norm text not null,
  hidden boolean not null default false,
  removed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key(event_id, member_id)
);
alter table cloud_words enable row level security;

create function _norm_word(w text) returns text language sql immutable as
$$ select lower(regexp_replace(normalize(coalesce(w,''), NFKC), '\s+', '', 'g')) $$;

create function cloud_submit(p_code text, p_token text, p_word text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); e events; w text := btrim(normalize(coalesce(p_word,''),NFKC));
begin
  select * into e from events where id=m.event_id;
  if e.cloud_locked then perform _err('LOCKED'); end if;
  w := regexp_replace(w,'\s+',' ','g');
  if char_length(w) < 1 or char_length(w) > 8 then perform _err('BAD_LENGTH'); end if;
  insert into cloud_words(event_id,member_id,word,norm) values(m.event_id,m.id,w,_norm_word(w))
   on conflict(event_id,member_id) do update set word=excluded.word, norm=excluded.norm, hidden=false, removed=false, updated_at=now();
  perform _bump(m.event_id,'cloud');
  return jsonb_build_object('word',w);
end $$;

create function _cloud_public(e events) returns jsonb language sql stable security definer set search_path=public,extensions as $$
  select jsonb_build_object('question',e.cloud_question,'locked',e.cloud_locked,'revealed',e.cloud_revealed,'seed',e.cloud_seed,
    'count',(select count(*) from cloud_words where event_id=e.id and not hidden and not removed),
    'words', case when e.cloud_revealed then coalesce((select jsonb_agg(jsonb_build_object('w',w,'n',n) order by n desc, w)
       from (select min(word) w, count(*) n from cloud_words where event_id=e.id and not hidden and not removed group by norm) t),'[]') end)
$$;

create function cloud_state(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); e events;
begin
  select * into e from events where id=m.event_id;
  return _cloud_public(e) || jsonb_build_object('mine',(select word from cloud_words where member_id=m.id and event_id=e.id and not removed));
end $$;

create function cloud_withdraw(p_code text, p_token text) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); e events;
begin
  select * into e from events where id=m.event_id;
  if e.cloud_locked then perform _err('LOCKED'); end if;
  update cloud_words set removed=true, updated_at=now() where member_id=m.id and event_id=m.event_id;
  perform _bump(m.event_id,'cloud');
end $$;
