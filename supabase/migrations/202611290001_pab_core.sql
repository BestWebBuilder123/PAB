create table if not exists public.pab_sessions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 name text not null default 'Untitled project' check(char_length(name) between 1 and 80),
 project_path text not null unique,
 status text not null default 'active' check(status in ('active','archived')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.pab_session_codes (
 session_id uuid primary key references public.pab_sessions(id) on delete cascade,
 code_hash text not null unique, created_at timestamptz not null default now()
);
create table if not exists public.pab_session_members (
 session_id uuid not null references public.pab_sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'editor' check(role in ('owner','editor','viewer')),
 joined_at timestamptz not null default now(), primary key(session_id,user_id)
);
create table if not exists public.pab_files (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.pab_sessions(id) on delete cascade,
 path text not null check(char_length(path) between 1 and 240),
 language text not null default 'text' check(char_length(language)<=32),
 content text not null default '', updated_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(session_id,path)
);
create index if not exists pab_sessions_owner_created_idx on public.pab_sessions(owner_id,created_at desc);
create index if not exists pab_members_user_joined_idx on public.pab_session_members(user_id,joined_at desc);
create index if not exists pab_files_session_idx on public.pab_files(session_id);
alter table public.pab_sessions enable row level security;
alter table public.pab_session_codes enable row level security;
alter table public.pab_session_members enable row level security;
alter table public.pab_files enable row level security;
create policy "PAB members can view their sessions" on public.pab_sessions for select to authenticated using(owner_id=(select auth.uid()) or exists(select 1 from public.pab_session_members m where m.session_id=pab_sessions.id and m.user_id=(select auth.uid())));
create policy "PAB owners can update session metadata" on public.pab_sessions for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy "Users can view their own PAB memberships" on public.pab_session_members for select to authenticated using(user_id=(select auth.uid()));
create policy "PAB session members can read files" on public.pab_files for select to authenticated using(exists(select 1 from public.pab_session_members m where m.session_id=pab_files.session_id and m.user_id=(select auth.uid())));
create policy "PAB editors can add files" on public.pab_files for insert to authenticated with check(exists(select 1 from public.pab_session_members m where m.session_id=pab_files.session_id and m.user_id=(select auth.uid()) and m.role in('owner','editor')) and (updated_by is null or updated_by=(select auth.uid())));
create policy "PAB editors can update files" on public.pab_files for update to authenticated using(exists(select 1 from public.pab_session_members m where m.session_id=pab_files.session_id and m.user_id=(select auth.uid()) and m.role in('owner','editor'))) with check(exists(select 1 from public.pab_session_members m where m.session_id=pab_files.session_id and m.user_id=(select auth.uid()) and m.role in('owner','editor')) and (updated_by is null or updated_by=(select auth.uid())));
create policy "PAB editors can delete files" on public.pab_files for delete to authenticated using(exists(select 1 from public.pab_session_members m where m.session_id=pab_files.session_id and m.user_id=(select auth.uid()) and m.role in('owner','editor')));
revoke all privileges on table public.pab_session_codes from anon,authenticated,PUBLIC;
grant select,update on public.pab_sessions to authenticated;
grant select on public.pab_session_members to authenticated;
grant select,insert,update,delete on public.pab_files to authenticated;
grant all on public.pab_sessions,public.pab_session_codes,public.pab_session_members,public.pab_files to service_role;
do $$ begin if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='pab_files') then alter publication supabase_realtime add table public.pab_files; end if; end $$;
