-- 仅管理员直接配置，空表表示未授权。private 不加入 Data API 暴露列表。
create table private.site_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id)
);
revoke all on private.site_owner from public, anon, authenticated;
alter table private.site_owner enable row level security;

create function private.caller_is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from private.site_owner where user_id = (select auth.uid()));
$$;

create function public.is_site_owner() returns boolean
language sql stable security invoker set search_path = '' as $$
  select private.caller_is_owner();
$$;

-- 由无登录、不可绕过 RLS 的角色执行带版本条件的修改。浏览器无直接改删权限。
create role workbench_writer nologin noinherit nobypassrls;
grant workbench_writer to postgres;
grant usage on schema auth, public to workbench_writer;
grant execute on function auth.uid() to workbench_writer;
grant usage on schema private to authenticated, workbench_writer;
revoke all on function private.caller_is_owner(), public.is_site_owner() from public, anon, authenticated;
grant execute on function private.caller_is_owner(), public.is_site_owner(), private.valid_zone(text)
  to authenticated, workbench_writer;

do $$
declare
  target text;
begin
  foreach target in array array['projects','tasks','events','notes','preferences'] loop
    execute format('create policy owned on public.%I for all to authenticated, workbench_writer
      using (owner_id = (select auth.uid()) and (select private.caller_is_owner()))
      with check (owner_id = (select auth.uid()) and (select private.caller_is_owner()))',target);
    execute format('grant select on public.%I to authenticated',target);
    execute format('grant select, update, delete on public.%I to workbench_writer',target);
  end loop;
end;
$$;

grant insert(id,name,archived_at) on public.projects to authenticated;
grant insert(id,title,project_id,planned_on,due_on,priority,completed_at) on public.tasks to authenticated;
grant insert(id,title,due_on,resolved_at) on public.events to authenticated;
grant insert(id,body) on public.notes to authenticated;
grant insert(id,time_zone,focus_minutes,break_minutes,search_provider) on public.preferences to authenticated;
