-- 給 Google 雲端硬碟備份程式用：列出故事牆上所有照片（需主辦密碼），匿名投稿不帶名字
create or replace function host_photo_export(p_code text, p_key text) returns jsonb
language plpgsql security definer set search_path=public,extensions as $$
declare e events := _host(p_code,p_key);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'path',p.photo_path,'q',q.title,'title',p.title,'body',p.body,
      'nick',case when p.show_nick then m.nickname end,'at',p.created_at,'status',p.status) order by p.created_at)
    from wall_posts p join wall_questions q on q.id=p.question_id join members m on m.id=p.member_id
    where p.event_id=e.id and p.photo_path is not null and p.status<>'withdrawn'),'[]');
end $$;
