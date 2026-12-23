create function private.stamp_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id <> old.id or new.owner_id <> old.owner_id then
    raise exception 'immutable_identity' using errcode='42501';
  end if;
  new.created_at := old.created_at;
  new.updated_at := clock_timestamp();
  new.version := old.version + 1;
  return new;
end;
$$;
revoke all on function private.stamp_row() from public, anon, authenticated;

do $$
declare
  target text;
begin
  foreach target in array array['projects','tasks','events','notes','preferences'] loop
    execute format('create trigger version_stamp before update on public.%I
                    for each row execute function private.stamp_row()',target);
  end loop;
end;
$$;

-- SQL NULL 表示删除，更新只接受白名单字段。标识符经过校验和引用，数据只走参数。
create function private.write_owned(target text, row_id uuid, expected bigint, changes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  allowed text[];
  assignments text;
  result jsonb;
  caller uuid := auth.uid();
begin
  if caller is null or not private.caller_is_owner() then
    raise exception 'permission_denied' using errcode='42501';
  end if;
  allowed := case target
    when 'projects' then array['name','archived_at']
    when 'tasks' then array['title','project_id','planned_on','due_on','priority','completed_at']
    when 'events' then array['title','due_on','resolved_at']
    when 'notes' then array['body']
    when 'preferences' then array['time_zone','focus_minutes','break_minutes','search_provider']
  end;
  if allowed is null or row_id is null or expected is null or expected < 1 then
    raise exception 'invalid_target' using errcode='22023';
  end if;
  if changes is null then
    execute format('delete from public.%I as t where t.id=$1 and t.owner_id=$2 and t.version=$3 returning to_jsonb(t)',target)
      into result using row_id,caller,expected;
  else
    if jsonb_typeof(changes) <> 'object' or changes = '{}'::jsonb or changes - allowed <> '{}'::jsonb then
      raise exception 'invalid_fields' using errcode='22023';
    end if;
    select string_agg(format('%1$I = (jsonb_populate_record(t,$4)).%1$I',field), ', ')
      into assignments from jsonb_object_keys(changes) as fields(field);
    execute format('update public.%I as t set %s where t.id=$1 and t.owner_id=$2 and t.version=$3 returning to_jsonb(t)',target,assignments)
      into result using row_id,caller,expected,changes;
  end if;
  if result is null then
    if not private.caller_is_owner() then
      raise exception 'permission_denied' using errcode='42501';
    end if;
    execute format('select to_jsonb(t) from public.%I as t where t.id=$1 and t.owner_id=$2',target)
      into result using row_id,caller;
    return jsonb_build_object('status',case when result is null then 'missing' else 'conflict' end,'row',result);
  end if;
  return jsonb_build_object('status',case when changes is null then 'deleted' else 'updated' end,'row',result);
end;
$$;
revoke all on function private.write_owned(text,uuid,bigint,jsonb) from public, anon, authenticated;
grant execute on function private.write_owned(text,uuid,bigint,jsonb) to authenticated;
grant create on schema private to workbench_writer;
alter function private.write_owned(text,uuid,bigint,jsonb) owner to workbench_writer;
revoke create on schema private from workbench_writer;

create function public.write_owned(target text, row_id uuid, expected bigint, changes jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.write_owned(target,row_id,expected,changes);
$$;
revoke all on function public.write_owned(text,uuid,bigint,jsonb) from public, anon, authenticated;
grant execute on function public.write_owned(text,uuid,bigint,jsonb) to authenticated;
