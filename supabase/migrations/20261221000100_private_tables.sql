-- 单独执行本迁移时，对两种浏览器角色均拒绝访问。
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function private.valid_zone(zone_name text) returns boolean
language sql stable strict set search_path = '' as $$
  select exists (select from pg_catalog.pg_timezone_names where name = zone_name);
$$;
revoke all on function private.valid_zone(text) from public, anon, authenticated;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  name text not null check (name ~ '[^[:space:]]'),
  archived_at timestamptz,
  unique (owner_id, id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  title text not null check (title ~ '[^[:space:]]'),
  project_id uuid,
  planned_on date,
  due_on date,
  priority text not null default 'medium' check (priority in ('high','medium','low')),
  completed_at timestamptz,
  foreign key (owner_id, project_id) references public.projects(owner_id, id)
);
create index tasks_by_project on public.tasks(owner_id, project_id);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  title text not null check (title ~ '[^[:space:]]'),
  due_on date not null,
  resolved_at timestamptz
);
create index events_by_date on public.events(owner_id, due_on);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  body text not null
);
create index notes_by_update on public.notes(owner_id, updated_at desc);

create table public.preferences (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() unique references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  time_zone text not null check (private.valid_zone(time_zone)),
  focus_minutes integer not null default 25 check (focus_minutes > 0),
  break_minutes integer not null default 5 check (break_minutes > 0),
  search_provider text not null default 'Google Scholar'
    check (search_provider in ('Google Scholar','PubMed','arXiv','Google'))
);

alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.events enable row level security;
alter table public.notes enable row level security;
alter table public.preferences enable row level security;
revoke all on public.projects, public.tasks, public.events, public.notes, public.preferences
  from public, anon, authenticated;
