-- 保留正文、时间和版本。旧客户端复制冲突稿时会带回读取到的布尔列。
alter table public.notes add column is_pinned boolean not null default false;
grant insert(is_pinned) on public.notes to authenticated;

-- 基于当前定义仅扩展便签分支，保留其他表、写入角色、身份和版本条件。
do $$
declare
  src text := pg_get_functiondef('private.write_owned(text,uuid,bigint,jsonb)'::regprocedure);
  previous text := 'when ''notes'' then array[''body'']';
begin
  if position(previous in src)=0 then raise exception 'unexpected_write_owned_definition'; end if;
  src := replace(src,previous,'when ''notes'' then array[''body'',''is_pinned'']');
  execute replace(src,'allowed := case target', $check$if target='notes' and changes ? 'is_pinned'
    and jsonb_typeof(changes->'is_pinned') is distinct from 'boolean' then
    raise exception 'invalid_fields' using errcode='22023';
  end if;
  allowed := case target$check$);
end;
$$;
