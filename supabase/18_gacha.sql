-- 扭蛋角色：每人一個，同一場活動不會重複。只新增，不改動既有資料表與函式。
create table if not exists member_chars(
  member_id uuid primary key references members(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  code text not null,
  seen text[] not null default '{}',      -- 抽過又換掉的，盡量不再抽到
  rolls int not null default 1,
  updated_at timestamptz not null default now(),
  unique(event_id, code)                  -- 資料庫層保證不重複
);
alter table member_chars enable row level security;

-- 角色名冊要和 js/chars.js 一致：48 種動物 × 2 色，gN 和 g(N+48) 是同一種動物
create or replace function _gacha_kinds() returns int language sql immutable as $$ select 48 $$;
create or replace function _gacha_total() returns int language sql immutable as $$ select 96 $$;
create or replace function _gacha_kind(c text) returns int language sql immutable set search_path=public as $$ select (substr(c,2)::int - 1) % _gacha_kinds() $$;

create or replace function gacha_me(p_code text, p_token text) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token);
begin
  return jsonb_build_object('code',(select code from member_chars where member_id=m.id));
end $$;

-- p_new=false：第一次抽；已經有角色就原樣回傳（網路重送不會多抽）。p_new=true：換一顆，舊的放回去
create or replace function gacha_draw(p_code text, p_token text, p_new boolean default false) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); cur member_chars; c text; n int; gid uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('gacha:'||m.event_id::text, 0));   -- 同一場活動一次只處理一個人抽
  select * into cur from member_chars where member_id=m.id;
  if cur.member_id is null or p_new then
    select x into c from (select 'g'||i x from generate_series(1,_gacha_total()) i) t
      where not exists(select 1 from member_chars mc where mc.event_id=m.event_id and mc.code=x)
      -- 先抽還沒有人有的動物種類（48 人以內每人種類都不同），再避開自己抽過的
      order by exists(select 1 from member_chars mk where mk.event_id=m.event_id and _gacha_kind(mk.code)=_gacha_kind(x)),
               (x = any(coalesce(cur.seen,'{}'))), random() limit 1;
    if c is null then perform _err('GACHA_EMPTY'); end if;
    insert into member_chars(member_id,event_id,code) values(m.id,m.event_id,c)
      on conflict(member_id) do update set code=excluded.code, seen=array_append(member_chars.seen,member_chars.code), rolls=member_chars.rolls+1, updated_at=now();
    -- 已經加入大挑戰的人，排行榜頭像一起換
    select quiz_game_id into gid from events where id=m.event_id;
    update quiz_players set avatar=c where game_id=gid and member_id=m.id;
    if found then perform _bump(m.event_id,'quiz_join'); end if;
  else c := cur.code; end if;
  select _gacha_total() - count(*) into n from member_chars where event_id=m.event_id;
  return jsonb_build_object('code',c,'left',n);
end $$;

-- 加入大挑戰：頭像直接用扭蛋角色，不再自己選，才不會重複
create or replace function quiz_join3(p_code text, p_token text, p_nick text default null) returns void language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); g quiz_games := _quiz_current(m.event_id); nk text := nullif(btrim(coalesce(p_nick,'')),'');
begin
  if g.id is null or g.status='ended' then perform _err('NO_GAME'); end if;
  if nk is not null and char_length(nk) > 12 then perform _err('BAD_NICK'); end if;
  insert into quiz_players(game_id,member_id,joined_idx,nick,avatar)
    values(g.id,m.id, case when g.status in ('open','closed') then g.idx+1 else g.idx end, nk, coalesce((select code from member_chars where member_id=m.id),'a1'))
   on conflict (game_id,member_id) do update set nick=coalesce(excluded.nick, quiz_players.nick), avatar=excluded.avatar;
  perform _bump(m.event_id,'quiz_join');
end $$;

revoke all on function _gacha_total(), _gacha_kinds(), _gacha_kind(text) from public, anon, authenticated;
grant execute on function gacha_me(text,text), gacha_draw(text,text,boolean), quiz_join3(text,text,text) to anon, authenticated;
