-- 留言送出即上牆（不需主辦審核；主辦仍可在後台撤下或置頂）
create or replace function wall_submit(p_code text, p_token text, p_question uuid, p_body text, p_screen boolean, p_book boolean, p_post uuid default null)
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
    insert into wall_posts(event_id,member_id,question_id,body,allow_screen,allow_book,status,approved_at)
      values(m.event_id,m.id,q.id,b,coalesce(p_screen,false),coalesce(p_book,false),'approved',now()) returning id into pid;
  else
    -- 被主辦撤下的留言，作者修改後也不會自動回到牆上
    update wall_posts set body=b, allow_screen=coalesce(p_screen,false), allow_book=coalesce(p_book,false), updated_at=now()
      where id=p_post and member_id=m.id and status<>'withdrawn' returning id into pid;
    if pid is null then perform _err('NOT_FOUND'); end if;
  end if;
  perform _bump(m.event_id,'wall');
  return jsonb_build_object('id',pid,'status',(select status from wall_posts where id=pid));
end $$;
