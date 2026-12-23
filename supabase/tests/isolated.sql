-- 仅在未配置站主的隔离测试项目执行。异常块在成功时也回滚，避免留下身份和记录。
do $$
declare
  a uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  item uuid := gen_random_uuid();
  project uuid := gen_random_uuid();
  target text;
  response jsonb;
  n int;
begin
  if exists(select from private.site_owner) then raise exception 'requires_unconfigured_test_project'; end if;
  begin
    insert into auth.users(id) values (a),(d);
    insert into private.site_owner(user_id) values (a);
    perform set_config('request.jwt.claim.sub', a::text, true);
    set local role authenticated;
    if not public.is_site_owner() then raise exception 'owner_check'; end if;
    insert into public.projects(id,name) values(project,'sample');
    insert into public.tasks(id,title,project_id) values(item,'sample',project);
    insert into public.events(id,title,due_on) values(item,'sample',current_date);
    insert into public.notes(id,body) values(item,'sample');
    insert into public.preferences(id,time_zone) values(item,'Asia/Shanghai');
    foreach target in array array['tasks','events','notes','preferences','projects'] loop
      if target='projects' then item:=project; end if;
      perform set_config('request.jwt.claim.sub', d::text, true);
      if public.is_site_owner() then raise exception 'denied_caller'; end if;
      execute format('select count(*) from public.%I',target) into n;
      if n<>0 then raise exception 'unexpected_read'; end if;
      begin
        perform public.write_owned(target,item,1,null);
        raise exception 'unexpected_write';
      exception when insufficient_privilege then null;
      end;
      reset role;
      set local role anon;
      begin
        execute format('select count(*) from public.%I',target) into n;
        raise exception 'unexpected_guest';
      exception when insufficient_privilege then null;
      end;
      reset role;
      set local role authenticated;
      perform set_config('request.jwt.claim.sub', a::text, true);
      response:= public.write_owned(target,item,1,case target
        when 'projects' then '{"name":"edited"}'::jsonb
        when 'tasks' then '{"priority":"high"}'::jsonb
        when 'events' then '{"title":"edited"}'::jsonb
        when 'notes' then '{"body":"edited"}'::jsonb
        else '{"time_zone":"UTC"}'::jsonb end);
      if response->>'status' is distinct from 'updated' or response#>>'{row,version}' is distinct from '2'
        then raise exception 'owner_update'; end if;
      if public.write_owned(target,item,1,null)->>'status' is distinct from 'conflict'
        then raise exception 'stale_delete'; end if;
      if public.write_owned(target,item,2,null)->>'status' is distinct from 'deleted'
        then raise exception 'owner_delete'; end if;
      if public.write_owned(target,item,2,null)->>'status' is distinct from 'missing'
        then raise exception 'missing_row'; end if;
    end loop;
    reset role;
    raise exception 'rollback_fixture' using errcode='Z1111';
  exception when sqlstate 'Z1111' then null;
  end;
  if exists(select from auth.users where id in (a,d)) or exists(select from private.site_owner)
    then raise exception 'rollback_failed'; end if;
end;
$$;
select true as passed;
