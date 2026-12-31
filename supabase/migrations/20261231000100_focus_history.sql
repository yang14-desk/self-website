-- 每轮不可变。删除只保留编号和版本，阻止超时后的重试复活记录。
create table private.focus_books (
  owner_id uuid primary key references auth.users(id),
  started_at timestamptz not null default now(),
  revision bigint not null default 0
);
create table private.focus_entries (
  owner_id uuid not null references private.focus_books(owner_id),
  id uuid not null,
  version integer not null default 1,
  body jsonb,
  created_at timestamptz not null default now(),
  primary key(owner_id,id),
  check ((version=1 and body is not null) or (version=2 and body is null))
);
alter table private.focus_books enable row level security;
alter table private.focus_entries enable row level security;
revoke all on private.focus_books,private.focus_entries from public,anon,authenticated;
grant select,insert,update on private.focus_books,private.focus_entries to workbench_writer;
create policy own_book on private.focus_books to workbench_writer
  using(owner_id=(select auth.uid()) and (select private.caller_is_owner()));
create policy own_entries on private.focus_entries to workbench_writer
  using(owner_id=(select auth.uid()) and (select private.caller_is_owner()));

create function private.focus_history(operation text, payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=private.writer_uid();
  item uuid;
  prev jsonb;
  segment jsonb;
  a bigint; b bigint:=0; duration_ms bigint:=0; planned bigint;
  book private.focus_books;
  page jsonb;
begin
  if actor is null or not private.caller_is_owner() then
    raise insufficient_privilege;
  end if;
  insert into private.focus_books(owner_id) values(actor) on conflict do nothing;
  select * into book from private.focus_books where owner_id=actor for update;
  if operation='list' then
    if book.revision=(payload->>'known')::bigint then
      return jsonb_build_object('unchanged',true);
    end if;
    select coalesce(jsonb_agg(t.body order by t.id),'[]'::jsonb) into page from
      (select id,body from private.focus_entries
       where owner_id=actor and version=1 and (payload->>'after' is null or id>(payload->>'after')::uuid)
       order by id limit 500) t;
    return jsonb_build_object('since',floor(extract(epoch from book.started_at)*1000),
      'revision',book.revision,'rows',page);
  end if;
  item:=(payload->>'id')::uuid;
  if item is null or payload->>'id'<>item::text then raise invalid_parameter_value; end if;
  select body into prev from private.focus_entries where owner_id=actor and id=item;
  if found then
    if prev is null then return '"deleted"'::jsonb; end if;
    if operation='save' then
      if prev=payload then return '"saved"'::jsonb; end if;
      return '"conflict"'::jsonb;
    end if;
    if operation is distinct from 'delete' or payload->>'version' is distinct from '1' then return '"conflict"'::jsonb; end if;
    update private.focus_entries set body=null,version=2 where owner_id=actor and id=item and version=1;
    update private.focus_books set revision=revision+1 where owner_id=actor;
    return '"deleted"'::jsonb;
  end if;
  if operation is distinct from 'save' or jsonb_typeof(payload->'spans') is distinct from 'array'
     or (payload - array['id','planned','mode','reason','spans'])<>'{}'::jsonb
     or jsonb_typeof(payload->'planned') is distinct from 'number'
     or (payload->>'planned')!~'^[0-9]+$' then raise invalid_parameter_value; end if;
  planned:=(payload->>'planned')::bigint;
  for segment in select value from jsonb_array_elements(payload->'spans') loop
    if jsonb_typeof(segment)<>'array' or jsonb_array_length(segment)<>2
       or jsonb_typeof(segment->0)<>'number' or jsonb_typeof(segment->1)<>'number'
       or segment->>0 !~ '^[0-9]+$' or segment->>1 !~ '^[0-9]+$' then raise invalid_parameter_value; end if;
    a:=(segment->>0)::bigint;
    if a<b then raise invalid_parameter_value; end if;
    b:=(segment->>1)::bigint;
    if b<=a or b>floor(extract(epoch from clock_timestamp())*1000)+300000 then raise invalid_parameter_value; end if;
    duration_ms:=duration_ms+b-a;
  end loop;
  if duration_ms=0 or (case payload->>'mode'
    when 'free' then planned=0 and payload->>'reason'='manual'
    when 'pomodoro' then planned between 60000 and 128849018820000 and planned%60000=0 and
      ((payload->>'reason'='complete' and planned=duration_ms) or
       (payload->>'reason'='early' and planned>duration_ms))
    else false end) is not true then raise invalid_parameter_value; end if;
  insert into private.focus_entries(owner_id,id,body) values(actor,item,payload);
  update private.focus_books set revision=revision+1 where owner_id=actor;
  return '"saved"'::jsonb;
end $$;
grant create on schema private to workbench_writer;
alter function private.focus_history(text,jsonb) owner to workbench_writer;
revoke create on schema private from workbench_writer;
create function public.focus_history(operation text, payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$
  select private.focus_history(operation,payload);
$$;
revoke all on function private.focus_history(text,jsonb),public.focus_history(text,jsonb) from public,anon,authenticated;
grant execute on function private.focus_history(text,jsonb),public.focus_history(text,jsonb) to authenticated;
