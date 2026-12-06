-- Optional: view counter for forum discussions.
-- Run once in Supabase → SQL Editor. Until then the board simply hides the
-- "Most viewed" sort and keeps the other orderings working.

alter table public.forum_posts
    add column if not exists view_count bigint not null default 0;

create index if not exists forum_posts_views_idx
    on public.forum_posts (subject, view_count desc);

-- One call per opened discussion. Security definer so visitors (anon) can
-- increment without update rights on the table itself; it can only bump the
-- counter, never change content.
create or replace function public.forum_register_view(target uuid)
returns void
language sql
security definer
set search_path = public
as $$
    update public.forum_posts
       set view_count = view_count + 1
     where id = target
       and is_hidden = false;
$$;

revoke all on function public.forum_register_view(uuid) from public;
grant execute on function public.forum_register_view(uuid) to anon, authenticated;
