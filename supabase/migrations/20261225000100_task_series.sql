-- 仅新增可空列。旧客户端仍可操作普通任务，系列必须通过事务入口。
alter table public.tasks
  add column note text check (char_length(note)<=4000),
  add column repeat_rule jsonb,
  add column occurrence_on date,
  add column series_id uuid,
  add column previous_id uuid,
  add column carry jsonb,
  add constraint series_complete check (
    (series_id is null and repeat_rule is null and occurrence_on is null and previous_id is null and carry is null)
    or (series_id is not null and repeat_rule is not null and occurrence_on is not null));
create unique index one_open_task on public.tasks(owner_id,series_id)
  where completed_at is null and series_id is not null;
create unique index one_successor on public.tasks(owner_id,series_id,previous_id) where previous_id is not null;
grant insert(note) on public.tasks to authenticated;
grant insert on public.tasks to workbench_writer;

-- 在原授权函数中扩充白名单，锁定行再判定是否已转成系列，避免旧页面越过检查。
do $$
declare
  src text := pg_get_functiondef('private.write_owned(text,uuid,bigint,jsonb)'::regprocedure);
begin
  if position('''priority'',''completed_at'']' in src)=0 or position('if changes is null then' in src)=0
    then raise exception 'unexpected_write_owned_definition'; end if;
  src:=replace(src,'''priority'',''completed_at'']','''priority'',''completed_at'',''note'']');
  execute replace(src,'if changes is null then',$guard$
    if target='tasks' then
      perform 1 from public.tasks t where t.id=row_id and t.owner_id=caller for update;
      if exists(select from public.tasks t where t.id=row_id and t.owner_id=caller and t.series_id is not null) then
        return jsonb_build_object('status','conflict','row',(select to_jsonb(t) from public.tasks t where t.id=row_id));
      end if;
      -- v1.2.0 回传全部列。仅兼容普通任务的空系列字段，非空值仍由白名单拒绝。
      if jsonb_typeof(changes)='object' then
        changes:=changes-array(select k from unnest(array['repeat_rule','occurrence_on','series_id','previous_id','carry']) k
          where changes->k='null'::jsonb);
      end if;
    end if;
    if changes is null then$guard$);
end;
$$;

-- 重试凭据只保留操作及行标识，不重复存储任务正文。
create table private.task_receipts (
  actor uuid not null, token uuid not null, target uuid not null, expected bigint not null,
  action text not null, added uuid, removed uuid, primary key(actor,token)
);
revoke all on private.task_receipts from public,anon,authenticated;
grant select,insert on private.task_receipts to workbench_writer;

create function private.next_task_day(r jsonb, earliest date) returns date
language plpgsql immutable strict set search_path='' as $$
declare
  a date:=(r->>'anchor')::date;
  d date:=greatest(a,earliest);
  n int:=(r->>'every')::int;
  span int;
  pos int;
  delta int;
  result date;
begin
  case r->>'unit'
  when 'day' then result:=a+((d-a+n-1)/n)*n;
  when 'week' then
    span:=7*n;
    pos:=(d-a+extract(isodow from a)::int-1)%span;
    select min((v::int-pos+span)%span) into delta from jsonb_array_elements_text(r->'days') as ds(v);
    result:=d+delta;
  when 'month','year' then
    span:=n*(case when r->>'unit'='month' then 1 else 12 end);
    delta:=((extract(year from d)::int-extract(year from a)::int)*12+
      extract(month from d)::int-extract(month from a)::int)/span*span;
    result:=(a+make_interval(months=>delta))::date;
    if result<d then result:=(a+make_interval(months=>delta+span))::date; end if;
  else raise exception 'invalid_unit';
  end case;
  if result<=coalesce((r->>'end')::date,date '9999-12-31') then return result; end if;
  return null;
end;
$$;
revoke all on function private.next_task_day(jsonb,date) from public,anon,authenticated;
grant execute on function private.next_task_day(jsonb,date) to workbench_writer;

create function private.task_action(row_id uuid,expected bigint,action text,changes jsonb,token uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  caller uuid:=private.writer_uid();
  item public.tasks;
  proposed public.tasks;
  child public.tasks;
  receipt private.task_receipts;
  r jsonb;
  anchor date;
  first_date date;
  next_date date;
  added_id uuid;
  removed_id uuid;
  saved jsonb;
  today date;
begin
  if caller is null or not private.caller_is_owner() then
    raise exception 'permission_denied' using errcode='42501';
  end if;
  if token is null or row_id is null or expected is null or action is null or expected<0 or action not in ('save','one','complete','skip','restore','detach','delete','stop') then
    raise exception 'invalid_action';
  end if;

  -- 同一操作串行重放。无效版本不占用凭据。
  perform pg_advisory_xact_lock(hashtextextended(token::text,0));
  select * into receipt from private.task_receipts t where t.actor=caller and t.token=task_action.token;
  if found then
    if (receipt.target,receipt.expected,receipt.action) is distinct from (row_id,expected,action)
      then raise exception 'invalid_retry'; end if;
    added_id:=receipt.added;
    removed_id:=receipt.removed;
  else
    select * into item from public.tasks t where t.id=row_id and t.owner_id=caller for update;
    if item.id is null and expected<>0 then return jsonb_build_object('status','missing'); end if;
    if item.id is not null and item.version<>expected then
      return jsonb_build_object('status','conflict','row',to_jsonb(item));
    end if;
    if action<>'save' and item.series_id is null then raise exception 'no_series'; end if;
    if item.completed_at is not null and action not in ('restore','detach','delete')
      then raise exception 'history_read_only'; end if;

    if action in ('save','one','stop') then
      if changes is null or jsonb_typeof(changes)<>'object' or
        changes-array['title','priority','project_id','planned_on','due_on','note','repeat_rule']<>'{}'
        then raise exception 'invalid_fields'; end if;
      proposed:=jsonb_populate_record(item,changes);
      first_date:=coalesce(proposed.planned_on,proposed.due_on);
      if action='stop' then
        proposed.repeat_rule:=null; proposed.occurrence_on:=null;
        proposed.series_id:=null; proposed.previous_id:=null; proposed.carry:=null;
      else
        if first_date is null or first_date not between date '1000-01-01' and date '9999-12-31'
          or proposed.due_on<proposed.planned_on or proposed.due_on>date '9999-12-31'
          then raise exception 'invalid_dates'; end if;
        if action='one' then
          proposed.repeat_rule:=item.repeat_rule;
          proposed.carry:=coalesce(item.carry,jsonb_build_object('title',item.title,'note',item.note,
            'priority',item.priority,'project_id',item.project_id,'planned_on',item.planned_on,'due_on',item.due_on));
        else
          r:=proposed.repeat_rule;
          anchor:=(r->>'anchor')::date;
          if r is null or jsonb_typeof(r)<>'object' or not r ?& array['unit','anchor','days','every','end','copy']
            or r-array['unit','anchor','days','every','end','copy']<>'{}'
            or jsonb_typeof(r->'every')<>'number' or (r->>'every')::int not between 1 and 99
            or jsonb_typeof(r->'copy')<>'boolean' or jsonb_typeof(r->'days')<>'array'
            or jsonb_array_length(r->'days')>7 or exists(
              select from jsonb_array_elements(r->'days') x where x::text !~ '^[0-6]$')
            or anchor is null or anchor not between date '1000-01-01' and first_date
            or (r->>'end')::date>date '9999-12-31'
            or private.next_task_day(r,anchor) is distinct from anchor
            or private.next_task_day(r,first_date) is distinct from first_date
            then raise exception 'invalid_rule'; end if;
          proposed.occurrence_on:=first_date;
          proposed.series_id:=coalesce(item.series_id,gen_random_uuid());
          proposed.carry:=null;
        end if;
      end if;
      if expected=0 then
        insert into public.tasks(id,owner_id,title,project_id,priority,planned_on,due_on,note,repeat_rule,series_id,occurrence_on)
          values(row_id,caller,proposed.title,proposed.project_id,proposed.priority,proposed.planned_on,proposed.due_on,
            proposed.note,proposed.repeat_rule,proposed.series_id,proposed.occurrence_on);
      else
        update public.tasks set title=proposed.title,priority=proposed.priority,project_id=proposed.project_id,
          planned_on=proposed.planned_on,due_on=proposed.due_on,note=proposed.note,repeat_rule=proposed.repeat_rule,
          occurrence_on=proposed.occurrence_on,series_id=proposed.series_id,previous_id=proposed.previous_id,
          carry=proposed.carry where id=row_id;
      end if;
    elsif action in ('complete','skip') then
      select (now() at time zone coalesce((select time_zone from public.preferences where owner_id=caller),'Asia/Shanghai'))::date into today;
      next_date:=private.next_task_day(item.repeat_rule,greatest(item.occurrence_on+1,today));
      if action='complete' then
        update public.tasks set completed_at=now() where id=row_id;
      else
        delete from public.tasks where id=row_id;
        removed_id:=row_id;
      end if;
      if next_date is not null then
        proposed:=jsonb_populate_record(item,coalesce(item.carry,'{}'));
        added_id:=gen_random_uuid();
        insert into public.tasks(id,owner_id,title,project_id,priority,note,planned_on,due_on,repeat_rule,
          series_id,occurrence_on,previous_id)
        values(added_id,caller,proposed.title,proposed.project_id,proposed.priority,
          case when (item.repeat_rule->>'copy')::boolean then proposed.note end,
          case when proposed.planned_on is not null then next_date end,
          case when proposed.due_on is not null then least(date '9999-12-31',next_date+coalesce(proposed.due_on-proposed.planned_on,0)) end,
          item.repeat_rule,item.series_id,next_date,row_id);
      end if;
    elsif action='delete' then
      delete from public.tasks where id=row_id;
      removed_id:=row_id;
    else
      if item.completed_at is null then raise exception 'not_completed'; end if;
      if action='restore' then
        select * into child from public.tasks t where t.previous_id=row_id and t.series_id=item.series_id
          and t.completed_at is null and t.version=1 for update;
        if not found then return jsonb_build_object('status','conflict','row',to_jsonb(item)); end if;
        removed_id:=child.id;
        delete from public.tasks where id=child.id;
        update public.tasks set completed_at=null where id=row_id;
      else
        update public.tasks set completed_at=null,series_id=null,repeat_rule=null,occurrence_on=null,
          previous_id=null,carry=null where id=row_id;
      end if;
    end if;
    insert into private.task_receipts(actor,token,target,expected,action,added,removed)
      values(caller,token,row_id,expected,action,added_id,removed_id);
  end if;
  select to_jsonb(t) into saved from public.tasks t where t.id=row_id;
  return jsonb_build_object('status',case when saved is null then 'deleted' else 'saved' end,
    'row',saved,'added',(select to_jsonb(t) from public.tasks t where t.id=added_id),'removed',removed_id);
end;
$$;
revoke all on function private.task_action(uuid,bigint,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function private.task_action(uuid,bigint,text,jsonb,uuid) to authenticated;
grant create on schema private to workbench_writer;
alter function private.task_action(uuid,bigint,text,jsonb,uuid) owner to workbench_writer;
revoke create on schema private from workbench_writer;
create function public.task_action(row_id uuid,expected bigint,action text,changes jsonb,token uuid)
returns jsonb language sql security invoker set search_path='' as $$
  select private.task_action(row_id,expected,action,changes,token);
$$;
revoke all on function public.task_action(uuid,bigint,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.task_action(uuid,bigint,text,jsonb,uuid) to authenticated;
