create extension if not exists pgcrypto with schema extensions;

create table events(
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  subtitle text default '',
  date_text text default '',
  venue text default '',
  intro text default '',
  entry_code text not null,
  host_hash text not null,
  screen_key text not null default encode(extensions.gen_random_bytes(9),'hex'),
  sections jsonb not null default '{"wall":"open","album":"open","bingo":"later","quiz":"later","metime":"later","cloud":"open"}',
  join_paused boolean not null default false,
  screen_mode text not null default 'title',
  screen_opts jsonb not null default '{}',
  cloud_question text not null default '如果用一個詞形容通識在你生命中的意義，你會選擇什麼？',
  cloud_locked boolean not null default false,
  cloud_revealed boolean not null default false,
  cloud_seed int not null default 1,
  bingo_game_id uuid,
  quiz_game_id uuid,
  created_at timestamptz not null default now()
);

create table members(
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  seq bigserial,
  nickname text not null,
  nick_norm text not null,
  token_hash text not null,
  recover_hash text,
  recover_exp timestamptz,
  revoked boolean not null default false,
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(event_id, nick_norm)
);
create index on members(token_hash);

create table pulse(
  event_id uuid not null references events(id) on delete cascade,
  topic text not null,
  v bigint not null default 0,
  primary key(event_id, topic)
);

alter table events enable row level security;
alter table members enable row level security;
alter table pulse enable row level security;
create policy pulse_read on pulse for select to anon, authenticated using (true);
alter publication supabase_realtime add table pulse;

create function _hash(t text) returns text language sql immutable set search_path=public,extensions as
$$ select encode(extensions.digest(t,'sha256'),'hex') $$;

create function _bump(eid uuid, t text) returns void language sql security definer set search_path=public,extensions as $$
  insert into pulse(event_id,topic,v) values(eid,t,1)
  on conflict(event_id,topic) do update set v = pulse.v + 1;
$$;

create function _err(code text) returns void language plpgsql as $$
begin raise exception '%', code using errcode='P0001'; end $$;

create function _member(p_code text, p_token text) returns members language plpgsql security definer set search_path=public,extensions as $$
declare m members;
begin
  select m2.* into m from members m2 join events e on e.id=m2.event_id
   where e.code=p_code and m2.token_hash=_hash(coalesce(p_token,'')) and not m2.revoked;
  if not found then perform _err('AUTH'); end if;
  if m.last_seen < now() - interval '15 seconds' then
    update members set last_seen=now() where id=m.id;
  end if;
  return m;
end $$;

create function _host(p_code text, p_key text) returns events language plpgsql security definer set search_path=public,extensions as $$
declare e events;
begin
  select * into e from events where code=p_code and host_hash=_hash(coalesce(p_key,''));
  if not found then perform pg_sleep(0.5); perform _err('HOST_AUTH'); end if;
  return e;
end $$;

create function _event(p_code text) returns events language plpgsql security definer set search_path=public,extensions as $$
declare e events;
begin
  select * into e from events where code=p_code;
  if not found then perform _err('NO_EVENT'); end if;
  return e;
end $$;

-- public event info
create function event_info(p_code text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code);
begin
  return jsonb_build_object('id',e.id,'code',e.code,'name',e.name,'subtitle',e.subtitle,'date_text',e.date_text,
    'venue',e.venue,'intro',e.intro,'sections',e.sections,'join_paused',e.join_paused,'screen_mode',e.screen_mode,
    'cloud_question',e.cloud_question,'now',now());
end $$;

create function join_event(p_code text, p_entry text, p_nick text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code); nick text := btrim(coalesce(p_nick,'')); tok text; m members;
begin
  if e.join_paused then perform _err('JOIN_PAUSED'); end if;
  if upper(btrim(coalesce(p_entry,''))) <> upper(e.entry_code) then perform pg_sleep(0.7); perform _err('BAD_ENTRY'); end if;
  if char_length(nick) < 1 or char_length(nick) > 12 then perform _err('BAD_NICK'); end if;
  if exists(select 1 from members where event_id=e.id and nick_norm=lower(nick)) then perform _err('NICK_TAKEN'); end if;
  tok := encode(extensions.gen_random_bytes(24),'hex');
  insert into members(event_id,nickname,nick_norm,token_hash) values(e.id,nick,lower(nick),_hash(tok)) returning * into m;
  perform _bump(e.id,'members');
  return jsonb_build_object('token',tok,'member_id',m.id,'nickname',m.nickname,'event_id',e.id);
end $$;

create function recover_member(p_code text, p_rcode text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare e events := _event(p_code); m members; tok text;
begin
  select * into m from members where event_id=e.id and recover_hash=_hash(upper(btrim(coalesce(p_rcode,'')))) and recover_exp > now() and not revoked;
  if not found then perform pg_sleep(0.7); perform _err('BAD_RECOVER'); end if;
  tok := encode(extensions.gen_random_bytes(24),'hex');
  update members set token_hash=_hash(tok), recover_hash=null, recover_exp=null where id=m.id;
  return jsonb_build_object('token',tok,'member_id',m.id,'nickname',m.nickname,'event_id',e.id);
end $$;

create function whoami(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  return jsonb_build_object('member_id',m.id,'nickname',m.nickname,'event_id',m.event_id);
end $$;
