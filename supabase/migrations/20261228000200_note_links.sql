-- 旧记录不改正文、时间和版本。保留归档前的归属，新增或改绑时与归档串行。
alter table public.notes
  add column project_id uuid,
  add column tags text[] not null default '{}',
  add foreign key (owner_id,project_id) references public.projects(owner_id,id);
grant insert(project_id,tags) on public.notes to authenticated;

create function private.note_links() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.project_id is not null and (tg_op='INSERT' or old.project_id is distinct from new.project_id) then
    perform from public.projects where owner_id=new.owner_id and id=new.project_id and archived_at is null for share;
    if not found then raise exception 'inactive_project' using errcode='23503'; end if;
  end if;
  if new.tags is null or array_ndims(new.tags)>1 or array_position(new.tags,null) is not null then
    raise exception 'invalid_tags' using errcode='22023';
  end if;
  new.tags:=array(
    select tag from (
      select regexp_replace(value,'^[[:space:]　]+|[[:space:]　]+$','','g') tag, pos
      from unnest(new.tags) with ordinality as items(value,pos)
    ) cleaned where tag<>'' group by tag order by min(pos)
  );
  return new;
end;
$$;
revoke all on function private.note_links() from public,anon,authenticated;
grant create on schema private to workbench_writer;
alter function private.note_links() owner to workbench_writer;
revoke create on schema private from workbench_writer;
create trigger check_note_links before insert or update of project_id,tags on public.notes
  for each row execute function private.note_links();

-- 复用版本条件及原身份检查，避免 jsonb_populate_record 把数字或对象转成标签。
do $$
declare
  src text:=pg_get_functiondef('private.write_owned(text,uuid,bigint,jsonb)'::regprocedure);
  previous text:='when ''notes'' then array[''body'',''is_pinned'']';
begin
  if position(previous in src)=0 or position('allowed := case target' in src)=0 then
    raise exception 'unexpected_write_owned_definition';
  end if;
  src:=replace(src,previous,'when ''notes'' then array[''body'',''is_pinned'',''project_id'',''tags'']');
  execute replace(src,'allowed := case target',$check$if target='notes' and changes ? 'tags' then
    if jsonb_typeof(changes->'tags') is distinct from 'array' or
        exists(select from jsonb_array_elements(changes->'tags') elem where jsonb_typeof(elem)<>'string') then
      raise exception 'invalid_tags' using errcode='22023';
    end if;
  end if;
  allowed := case target$check$);
end;
$$;
