-- 目标关闭用 NULL 表示。沿用账号偏好的版本检查及现有行级权限。
alter table public.preferences add column focus_goal_minutes integer
  check (focus_goal_minutes between 1 and 1440);

do $$
declare
  prefs text:=pg_get_functiondef('private.write_owned(text,uuid,bigint,jsonb)'::regprocedure);
  history text:=pg_get_functiondef('private.focus_history(text,jsonb)'::regprocedure);
  fields text:=$old$when 'preferences' then array['time_zone','focus_minutes','break_minutes','search_provider']$old$;
  filter text:='where owner_id=actor and version=1 and';
begin
  if position(fields in prefs)=0 or position(filter in history)=0 then
    raise exception 'unexpected_focus_definition';
  end if;
  execute replace(prefs,fields,
    $new$when 'preferences' then array['time_zone','focus_minutes','break_minutes','search_provider','focus_goal_minutes']$new$);
  -- 首页只读与工作日相交的轮次。恰在零点完成的轮次仍需计次。
  execute replace(history,filter,filter || $window$
        (not (payload ? 'fromMs') or (
          (body->'spans'->-1->>1)::bigint >= (payload->>'fromMs')::bigint and
          (body->'spans'->0->>0)::bigint < (payload->>'untilMs')::bigint
        )) and $window$);
end $$;
