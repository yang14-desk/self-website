-- 托管环境中 postgres 无权将 auth 架构的 USAGE 转授给写入角色。
-- 在定义时绑定 auth.uid()，运行时只需既有函数执行权。保持调用者权限。
create function private.writer_uid() returns uuid
language sql stable security invoker set search_path = ''
return auth.uid();
revoke all on function private.writer_uid() from public,anon,authenticated;
grant execute on function private.writer_uid() to workbench_writer;

-- 保留第三次迁移中的字段白名单、所属角色及已授予的权限。
do $$
declare
  old_definition text := pg_get_functiondef('private.write_owned(text,uuid,bigint,jsonb)'::regprocedure);
begin
  if position('caller uuid := auth.uid();' in old_definition)=0 then
    raise exception 'unexpected_write_owned_definition';
  end if;
  execute replace(old_definition,'caller uuid := auth.uid();','caller uuid := private.writer_uid();');
end;
$$;
