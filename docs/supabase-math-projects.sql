-- Replayable in the Supabase SQL editor. No public table reads, even for shared work.
begin;
create table if not exists public.math_projects (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    name text not null check (char_length(btrim(name)) between 1 and 80 and char_length(name) <= 80),
    snapshot text not null check (octet_length(snapshot) <= 262144),
    tool text generated always as (snapshot::jsonb ->> 'tool') stored not null
        check (tool in ('2d','3d','geometry','stats','matrix','experiments')),
    thumbnail text not null default '' check (octet_length(thumbnail) <= 131072 and
        (thumbnail = '' or thumbnail ~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$')),
    updated_at timestamptz not null default clock_timestamp(),
    share_token uuid unique
);
create index if not exists math_projects_recent on public.math_projects(owner_id, updated_at desc, id);

alter table public.math_projects enable row level security;
revoke all on public.math_projects from public, anon, authenticated;
grant select, delete, insert (name, snapshot, thumbnail), update (name, snapshot, thumbnail)
    on public.math_projects to authenticated;
drop policy if exists math_projects_owner on public.math_projects;
create policy math_projects_owner on public.math_projects for all to authenticated
    using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- updated_at is also the compare-and-swap key for editing in multiple tabs.
create or replace function public.math_project_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
    new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
    return new;
end;
$$;
create or replace trigger math_project_stamp before update of name, snapshot, thumbnail
on public.math_projects for each row execute function public.math_project_stamp();

-- Clients cannot write tokens directly, including reusing a revoked token on another project.
create or replace function public.set_math_project_share(project_id uuid, enabled boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare token uuid;
begin
    update public.math_projects
       set share_token = case when enabled then coalesce(share_token, gen_random_uuid()) end
     where id = project_id and owner_id = auth.uid()
     returning share_token into token;
    if not found then raise exception 'Project unavailable'; end if;
    return token;
end;
$$;
revoke all on function public.set_math_project_share(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_math_project_share(uuid, boolean) to authenticated;

-- One bearer link reads the latest saved snapshot only, never the owner or private id.
create or replace function public.read_math_project(token uuid)
returns table (name text, snapshot text) language sql stable security definer set search_path = '' as $$
    select p.name, p.snapshot from public.math_projects p where p.share_token = token;
$$;
revoke all on function public.read_math_project(uuid) from public, anon, authenticated;
grant execute on function public.read_math_project(uuid) to anon, authenticated;
commit;
