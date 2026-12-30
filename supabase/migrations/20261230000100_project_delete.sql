-- 仅在 write_owned 的站主和版本条件命中后执行，关联变更与删除一同提交或回滚。
-- 沿用调用角色、行级策略及版本触发器。仅本次改过课题时，后续模板可能指向另一个课题。
create function private.detach_project() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  update public.tasks
    set project_id=nullif(project_id,old.id),
        carry=case when carry->>'project_id'=old.id::text
                   then jsonb_set(carry,'{project_id}','null'::jsonb) else carry end
    where owner_id=old.owner_id and (project_id=old.id or carry->>'project_id'=old.id::text);

  update public.notes set project_id=null
    where owner_id=old.owner_id and project_id=old.id;
  return old;
end;
$$;
revoke all on function private.detach_project() from public,anon,authenticated;
create trigger detach_project before delete on public.projects
  for each row execute function private.detach_project();
