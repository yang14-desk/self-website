-- 仅增量变更。旧页面省略步骤时保持原清单，系列仍由同一事务推进。
alter table public.projects
  add column description text check (char_length(description)<=2000),
  add column color text not null default 'blue' check (color in ('blue','teal','violet','amber','rose','slate'));
grant insert(description,color) on public.projects to authenticated;
do $$
declare
  src text:=pg_get_functiondef('private.write_owned(text,uuid,bigint,jsonb)'::regprocedure);
begin
  if position('''name'',''archived_at'']' in src)=0 then raise exception 'unexpected_write_owned_definition'; end if;
  execute replace(src,'''name'',''archived_at'']','''name'',''archived_at'',''description'',''color'']');
end;
$$;

-- 归档与新增串行化。保留已有归属，重复系列继续生成但不再加入归档课题。
create function private.active_project() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.project_id is null or (tg_op='UPDATE' and old.project_id=new.project_id) then return new; end if;
  perform from public.projects where owner_id=new.owner_id and id=new.project_id and archived_at is null for share;
  if not found then
    if new.previous_id is not null and tg_op='INSERT' then new.project_id:=null;
    else raise exception 'inactive_project' using errcode='23503'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.active_project() from public,anon,authenticated;
grant create on schema private to workbench_writer;
alter function private.active_project() owner to workbench_writer;
revoke create on schema private from workbench_writer;
create trigger check_project before insert or update of project_id on public.tasks
  for each row execute function private.active_project();

alter table public.tasks add unique(owner_id,id);
create table public.task_steps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  task_id uuid not null,
  title text not null check (title ~ '[^[:space:]]'),
  position integer not null check (position>0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check(version>0),
  foreign key(owner_id,task_id) references public.tasks(owner_id,id) on delete cascade,
  unique(owner_id,task_id,position) deferrable initially deferred
);
alter table public.task_steps enable row level security;
revoke all on public.task_steps from public,anon,authenticated;
grant select on public.task_steps to authenticated;
grant select,insert,update,delete on public.task_steps to workbench_writer;
create policy owned on public.task_steps for all to authenticated,workbench_writer
  using (owner_id=(select auth.uid()) and (select private.caller_is_owner()))
  with check (owner_id=(select auth.uid()) and (select private.caller_is_owner()));
create trigger version_stamp before update on public.task_steps for each row execute function private.stamp_row();

-- 每页任务与步骤取同一快照。避免独立分页导致新旧版本混合或清单被截断。
create view public.tasks_with_steps with (security_invoker=true) as
  select t.*,coalesce((
    select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'completed_at',s.completed_at) order by s.position)
    from public.task_steps s where s.owner_id=t.owner_id and s.task_id=t.id
  ),'[]'::jsonb) steps from public.tasks t;
revoke all on public.tasks_with_steps from public,anon,authenticated;
grant select on public.tasks_with_steps to authenticated,workbench_writer;

-- 调用者已锁定并校验主任务版本。位置由数组得出，不能指定归属、嵌套或挪用其他任务的步骤。
create function private.save_steps(actor uuid,parent uuid,items jsonb) returns void
language plpgsql set search_path='' as $$
begin
  if jsonb_typeof(items)<>'array' or exists (
    select from jsonb_array_elements(items) x where jsonb_typeof(x)<>'object'
      or not x ?& array['id','title','completed_at'] or x-array['id','title','completed_at']<>'{}'
      or jsonb_typeof(x->'title')<>'string'
  ) then raise exception 'invalid_steps'; end if;
  delete from public.task_steps s where s.owner_id=actor and s.task_id=parent and not exists (
    select from jsonb_array_elements(items) x where (x->>'id')::uuid=s.id
  );
  with incoming as (
    select (x->>'id')::uuid id,btrim(x->>'title') title,n::integer pos,(x->>'completed_at')::timestamptz completed
    from jsonb_array_elements(items) with ordinality as a(x,n)
  )
  insert into public.task_steps as s (id,owner_id,task_id,title,position,completed_at)
    select id,actor,parent,title,pos,completed from incoming
    on conflict (id) do update set title=excluded.title,position=excluded.position,completed_at=excluded.completed_at
    where s.owner_id=actor and s.task_id=parent
      and (s.title,s.position,s.completed_at) is distinct from (excluded.title,excluded.position,excluded.completed_at);
  if (select count(*) from public.task_steps where owner_id=actor and task_id=parent)<>jsonb_array_length(items)
    then raise exception 'invalid_step_identity'; end if;
end;
$$;
revoke all on function private.save_steps(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.save_steps(uuid,uuid,jsonb) to workbench_writer;

create or replace function private.task_action(row_id uuid,expected bigint,action text,changes jsonb,token uuid)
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
  steps jsonb;
  inherited jsonb;
  plain_completion timestamptz;
  finish boolean:=false;
begin
  if caller is null or not private.caller_is_owner() then
    raise exception 'permission_denied' using errcode='42501';
  end if;
  if token is null or row_id is null or expected is null or action is null or expected<0 or action not in ('plain','save','one','complete','skip','restore','detach','delete','stop') then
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
      return jsonb_build_object('status','conflict','row',(select to_jsonb(t) from public.tasks_with_steps t where t.id=row_id));
    end if;
    if action='plain' and item.series_id is not null then raise exception 'series_requires_action'; end if;
    if action not in ('plain','save') and item.series_id is null then raise exception 'no_series'; end if;
    if item.completed_at is not null and action not in ('restore','detach','delete','plain')
      then raise exception 'history_read_only'; end if;

    if action in ('plain','save','one','stop') then
      steps:=changes->'steps';
      finish:=coalesce((changes->>'finish')::boolean,false);
      changes:=changes-array['steps','finish'];
      if action='plain' then
        plain_completion:=(changes->>'completed_at')::timestamptz;
        changes:=changes-'completed_at';
      end if;
      if changes is null or jsonb_typeof(changes)<>'object' or
        changes-array['title','priority','project_id','planned_on','due_on','note','repeat_rule']<>'{}'
        then raise exception 'invalid_fields'; end if;
      proposed:=jsonb_populate_record(item,changes);
      first_date:=coalesce(proposed.planned_on,proposed.due_on);
      if action='plain' then
        if proposed.repeat_rule is not null then raise exception 'invalid_rule'; end if;
        proposed.completed_at:=plain_completion;
      elsif action='stop' then
        proposed.repeat_rule:=null; proposed.occurrence_on:=null;
        proposed.series_id:=null; proposed.previous_id:=null; proposed.carry:=null;
      else
        if first_date is null or first_date not between date '1000-01-01' and date '9999-12-31'
          or proposed.due_on<proposed.planned_on or proposed.due_on>date '9999-12-31'
          then raise exception 'invalid_dates'; end if;
        if action='one' then
          proposed.repeat_rule:=item.repeat_rule;
          proposed.carry:=coalesce(jsonb_build_object('step_titles','[]'::jsonb)||item.carry,jsonb_build_object('title',item.title,'note',item.note,
            'priority',item.priority,'project_id',item.project_id,'planned_on',item.planned_on,'due_on',item.due_on,
            'step_titles',(select coalesce(jsonb_agg(s.title order by s.position),'[]') from public.task_steps s
              where s.owner_id=caller and s.task_id=row_id)));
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
        insert into public.tasks(id,owner_id,title,project_id,priority,planned_on,due_on,note,repeat_rule,series_id,occurrence_on,completed_at)
          values(row_id,caller,proposed.title,proposed.project_id,proposed.priority,proposed.planned_on,proposed.due_on,
            proposed.note,proposed.repeat_rule,proposed.series_id,proposed.occurrence_on,proposed.completed_at);
      else
        update public.tasks set title=proposed.title,priority=proposed.priority,project_id=proposed.project_id,
          planned_on=proposed.planned_on,due_on=proposed.due_on,note=proposed.note,repeat_rule=proposed.repeat_rule,
          occurrence_on=proposed.occurrence_on,series_id=proposed.series_id,previous_id=proposed.previous_id,
          completed_at=proposed.completed_at,carry=proposed.carry where id=row_id;
      end if;
      if steps is not null then perform private.save_steps(caller,row_id,steps); end if;
      if finish then select * into item from public.tasks where id=row_id; end if;
    end if;
    if finish or action in ('complete','skip') then
      -- 在跳过删除之前取出模板。仅本次修改保留最初清单（包括空清单）。
      select coalesce(item.carry->'step_titles',jsonb_agg(s.title order by s.position),'[]') into inherited
        from public.task_steps s where s.owner_id=caller and s.task_id=row_id;
      select (now() at time zone coalesce((select time_zone from public.preferences where owner_id=caller),'Asia/Shanghai'))::date into today;
      next_date:=private.next_task_day(item.repeat_rule,greatest(item.occurrence_on+1,today));
      if finish or action='complete' then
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
        insert into public.task_steps(owner_id,task_id,title,position)
          select caller,added_id,x,n from jsonb_array_elements_text(inherited) with ordinality as a(x,n);
      end if;
    elsif action='delete' then
      delete from public.tasks where id=row_id;
      removed_id:=row_id;
    elsif action in ('restore','detach') then
      if item.completed_at is null then raise exception 'not_completed'; end if;
      if action='restore' then
        select * into child from public.tasks t where t.previous_id=row_id and t.series_id=item.series_id
          and t.completed_at is null and t.version=1 for update;
        if not found then return jsonb_build_object('status','conflict','row',(select to_jsonb(t) from public.tasks_with_steps t where t.id=row_id)); end if;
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
  select to_jsonb(t) into saved from public.tasks_with_steps t where t.id=row_id;
  return jsonb_build_object('status',case when saved is null then 'deleted' else 'saved' end,
    'row',saved,'added',(select to_jsonb(t) from public.tasks_with_steps t where t.id=added_id),'removed',removed_id);
end;
$$;
