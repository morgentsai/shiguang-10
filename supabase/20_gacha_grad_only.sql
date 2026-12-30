-- 2026-12-30 Morgen 決定：扭蛋只留畢業版，不再抽原味版（g1–g48）
-- p_new=false：第一次抽；已經有角色就原樣回傳（網路重送不會多抽）。p_new=true：換一顆，舊的放回去
create or replace function gacha_draw(p_code text, p_token text, p_new boolean default false) returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare m members := _member(p_code,p_token); cur member_chars; c text; n int; gid uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('gacha:'||m.event_id::text, 0));   -- 同一場活動一次只處理一個人抽
  select * into cur from member_chars where member_id=m.id;
  if cur.member_id is null or p_new then
    -- 只抽畢業版（g49–g96），48 種各一個；先避開自己抽過的
    select x into c from (select 'g'||(_gacha_kinds()+i) x from generate_series(1,_gacha_kinds()) i) t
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
  select _gacha_kinds() - count(*) into n from member_chars where event_id=m.event_id;
  return jsonb_build_object('code',c,'left',n);
end $$;

-- 已經抽到原味版的人，換成同一種小吃的畢業版（同場沒人占用時）
update member_chars mc set code='g'||(substr(code,2)::int+_gacha_kinds()), updated_at=now()
 where substr(code,2)::int <= _gacha_kinds()
   and not exists(select 1 from member_chars o where o.event_id=mc.event_id and o.code='g'||(substr(mc.code,2)::int+_gacha_kinds()));
update quiz_players p set avatar=mc.code from member_chars mc
 where mc.member_id=p.member_id and p.avatar ~ '^g[0-9]+$' and p.avatar<>mc.code;
