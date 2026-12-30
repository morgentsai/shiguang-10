-- 2026-12-30 Morgen 要求畢業版擴充到 60 種（新增 g97–g108）。要先更新網站、再套用這份，舊版網頁不認得新角色
-- p_new=false：第一次抽；已經有角色就原樣回傳（網路重送不會多抽）。p_new=true：換一顆，舊的放回去
create or replace function gacha_draw(p_code text, p_token text, p_new boolean default false) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); cur member_chars; c text; n int; gid uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('gacha:'||m.event_id::text, 0));   -- 同一場活動一次只處理一個人抽
  select * into cur from member_chars where member_id=m.id;
  if cur.member_id is null or p_new then
    -- 只抽畢業版（g49–g108），60 種各一個；先避開自己抽過的
    select x into c from (select 'g'||i x from generate_series(49,108) i) t
      where not exists(select 1 from member_chars mc where mc.event_id=m.event_id and mc.code=x)
      order by (x = any(coalesce(cur.seen,'{}'))), random() limit 1;
    if c is null then perform _err('GACHA_EMPTY'); end if;
    insert into member_chars(member_id,event_id,code) values(m.id,m.event_id,c)
      on conflict(member_id) do update set code=excluded.code, seen=array_append(member_chars.seen,member_chars.code), rolls=member_chars.rolls+1, updated_at=now();
    -- 已經加入大挑戰的人，排行榜頭像一起換
    select quiz_game_id into gid from events where id=m.event_id;
    update quiz_players set avatar=c where game_id=gid and member_id=m.id;
    if found then perform _bump(m.event_id,'quiz_join'); end if;
  else c := cur.code; end if;
  select 60 - count(*) into n from member_chars where event_id=m.event_id;
  return jsonb_build_object('code',c,'left',n);
end $$;
