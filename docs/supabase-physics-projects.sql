-- Physics cloud projects. Applied by the Supabase workflow. Verify read_physics_project before enabling PUBLIC_PHYSICS_CLOUD.
begin;
create table if not exists public.physics_projects (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 name text not null check (char_length(btrim(name)) between 1 and 80 and char_length(name)<=80),
 scene text not null,
 snapshot text not null check (octet_length(snapshot)<=262144),
 updated_at timestamptz not null default clock_timestamp(),
 share_token uuid unique
);
-- Also update installations created before the rotation workspace.
alter table public.physics_projects drop constraint if exists physics_projects_scene_check;
alter table public.physics_projects add constraint physics_projects_scene_check check (scene in ('free','rigid','rotation','tracks','fall','swing','collision','spring','incline','program','space','waves'));
create index if not exists physics_projects_recent on public.physics_projects(owner_id,updated_at desc,id);
alter table public.physics_projects enable row level security;
revoke all on public.physics_projects from public,anon,authenticated;
grant select,insert(name,scene,snapshot),update(name,scene,snapshot),delete on public.physics_projects to authenticated;
drop policy if exists physics_projects_owner on public.physics_projects;
create policy physics_projects_owner on public.physics_projects for all to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create or replace function public.physics_project_stamp() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at:=greatest(clock_timestamp(),old.updated_at+interval '1 microsecond'); return new; end; $$;
drop trigger if exists physics_project_stamp on public.physics_projects;
create trigger physics_project_stamp before update of name,scene,snapshot on public.physics_projects for each row execute function public.physics_project_stamp();
create or replace function public.set_physics_project_share(project_id uuid,enabled boolean) returns uuid language plpgsql security definer set search_path='' as $$ declare token uuid; begin update public.physics_projects set share_token=case when enabled then coalesce(share_token,gen_random_uuid()) end where id=project_id and owner_id=auth.uid() returning share_token into token; if not found then raise exception 'Project unavailable'; end if; return token; end; $$;
revoke all on function public.set_physics_project_share(uuid,boolean) from public,anon,authenticated; grant execute on function public.set_physics_project_share(uuid,boolean) to authenticated;
create or replace function public.read_physics_project(token uuid) returns table(name text,scene text,snapshot text) language sql stable security definer set search_path='' as $$ select p.name,p.scene,p.snapshot from public.physics_projects p where p.share_token=token; $$;
revoke all on function public.read_physics_project(uuid) from public,anon,authenticated;
grant execute on function public.read_physics_project(uuid) to anon,authenticated;
commit;
