-- ============================================================
-- Antemundane spræc — subject forums
-- Run this once in Supabase → SQL Editor.
-- gen_random_uuid() is built into Postgres 13+, so no extension is needed.
-- Safe to re-run: every object is created with IF NOT EXISTS / OR REPLACE.
--
-- One database, three isolated boards. Rows carry a `subject`
-- column and every client query filters by it, so a physics post
-- can never appear in the mathematics or philosophy board.
-- ============================================================


-- ------------------------------------------------------------
-- Posts
-- ------------------------------------------------------------
create table if not exists public.forum_posts (
    id uuid primary key default gen_random_uuid(),
    subject text not null check (subject in ('physics', 'mathematics', 'philosophy')),
    author_id uuid not null references auth.users (id) on delete cascade,
    author_name text not null default 'Member',
    author_avatar text,
    title text not null check (char_length(btrim(title)) between 1 and 200),
    body text not null default '',
    drawing_svg text,
    like_count integer not null default 0,
    heart_count integer not null default 0,
    comment_count integer not null default 0,
    is_hidden boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists forum_posts_board_idx
    on public.forum_posts (subject, created_at desc);

-- ------------------------------------------------------------
-- Comments (one level of replies through parent_id)
-- ------------------------------------------------------------
create table if not exists public.forum_comments (
    id uuid primary key default gen_random_uuid(),
    post_id uuid not null references public.forum_posts (id) on delete cascade,
    parent_id uuid references public.forum_comments (id) on delete cascade,
    author_id uuid not null references auth.users (id) on delete cascade,
    author_name text not null default 'Member',
    author_avatar text,
    body text not null check (char_length(btrim(body)) between 1 and 5000),
    created_at timestamptz not null default now()
);

create index if not exists forum_comments_post_idx
    on public.forum_comments (post_id, created_at asc);

-- ------------------------------------------------------------
-- Reactions
-- ------------------------------------------------------------
create table if not exists public.forum_likes (
    post_id uuid not null references public.forum_posts (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (post_id, user_id)
);

create table if not exists public.forum_hearts (
    post_id uuid not null references public.forum_posts (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (post_id, user_id)
);

-- ------------------------------------------------------------
-- Reports
-- ------------------------------------------------------------
create table if not exists public.forum_reports (
    id uuid primary key default gen_random_uuid(),
    target_type text not null check (target_type in ('post', 'comment')),
    target_id uuid not null,
    reporter_id uuid not null references auth.users (id) on delete cascade,
    reason text not null check (char_length(btrim(reason)) between 3 and 1000),
    status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
    created_at timestamptz not null default now(),
    unique (reporter_id, target_type, target_id)
);

-- ------------------------------------------------------------
-- Author snapshot: copy display name + avatar from auth metadata
-- so boards never need to read the profiles table (and stay
-- working even when a profile row is missing).
-- ------------------------------------------------------------
create or replace function public.forum_fill_author()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    meta jsonb;
    email text;
begin
    select coalesce(u.raw_user_meta_data, '{}'::jsonb), u.email
      into meta, email
      from auth.users u
     where u.id = new.author_id;

    new.author_name := coalesce(
        nullif(btrim(meta ->> 'display_name'), ''),
        nullif(split_part(coalesce(email, ''), '@', 1), ''),
        'Member'
    );
    new.author_avatar := nullif(btrim(meta ->> 'avatar_url'), '');
    return new;
end;
$$;

drop trigger if exists forum_posts_fill_author on public.forum_posts;
create trigger forum_posts_fill_author
    before insert or update of author_id on public.forum_posts
    for each row execute function public.forum_fill_author();

drop trigger if exists forum_comments_fill_author on public.forum_comments;
create trigger forum_comments_fill_author
    before insert or update of author_id on public.forum_comments
    for each row execute function public.forum_fill_author();

-- ------------------------------------------------------------
-- Denormalised counters (security definer: a reader's like must
-- be able to bump a count on somebody else's post).
-- ------------------------------------------------------------
create or replace function public.forum_counter_refresh()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    target_post uuid;
    delta integer := case when tg_op = 'INSERT' then 1 else -1 end;
begin
    target_post := case
        when tg_table_name = 'forum_comments' then
            case when tg_op = 'DELETE' then old.post_id else new.post_id end
        else
            case when tg_op = 'DELETE' then old.post_id else new.post_id end
    end;

    if tg_table_name = 'forum_comments' then
        update public.forum_posts
           set comment_count = greatest(0, comment_count + delta)
         where id = target_post;
    elsif tg_table_name = 'forum_likes' then
        update public.forum_posts
           set like_count = greatest(0, like_count + delta)
         where id = target_post;
    elsif tg_table_name = 'forum_hearts' then
        update public.forum_posts
           set heart_count = greatest(0, heart_count + delta)
         where id = target_post;
    end if;

    return null;
end;
$$;

drop trigger if exists forum_comments_counter on public.forum_comments;
create trigger forum_comments_counter
    after insert or delete on public.forum_comments
    for each row execute function public.forum_counter_refresh();

drop trigger if exists forum_likes_counter on public.forum_likes;
create trigger forum_likes_counter
    after insert or delete on public.forum_likes
    for each row execute function public.forum_counter_refresh();

drop trigger if exists forum_hearts_counter on public.forum_hearts;
create trigger forum_hearts_counter
    after insert or delete on public.forum_hearts
    for each row execute function public.forum_counter_refresh();

create or replace function public.forum_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists forum_posts_touch on public.forum_posts;
create trigger forum_posts_touch
    before update on public.forum_posts
    for each row execute function public.forum_touch_updated_at();

-- ------------------------------------------------------------
-- Row level security
-- ------------------------------------------------------------
alter table public.forum_posts enable row level security;
alter table public.forum_comments enable row level security;
alter table public.forum_likes enable row level security;
alter table public.forum_hearts enable row level security;
alter table public.forum_reports enable row level security;

-- Posts: anyone may read visible posts; only signed-in authors write.
drop policy if exists forum_posts_read on public.forum_posts;
create policy forum_posts_read on public.forum_posts
    for select using (is_hidden = false or author_id = auth.uid());

drop policy if exists forum_posts_insert on public.forum_posts;
create policy forum_posts_insert on public.forum_posts
    for insert to authenticated
    with check (author_id = auth.uid());

drop policy if exists forum_posts_update on public.forum_posts;
create policy forum_posts_update on public.forum_posts
    for update to authenticated
    using (author_id = auth.uid())
    with check (author_id = auth.uid());

drop policy if exists forum_posts_delete on public.forum_posts;
create policy forum_posts_delete on public.forum_posts
    for delete to authenticated
    using (author_id = auth.uid());

-- Comments
drop policy if exists forum_comments_read on public.forum_comments;
create policy forum_comments_read on public.forum_comments
    for select using (true);

drop policy if exists forum_comments_insert on public.forum_comments;
create policy forum_comments_insert on public.forum_comments
    for insert to authenticated
    with check (author_id = auth.uid());

drop policy if exists forum_comments_delete on public.forum_comments;
create policy forum_comments_delete on public.forum_comments
    for delete to authenticated
    using (author_id = auth.uid());

-- Likes / hearts: public read (needed for "my reactions"), own writes.
drop policy if exists forum_likes_read on public.forum_likes;
create policy forum_likes_read on public.forum_likes
    for select using (true);

drop policy if exists forum_likes_insert on public.forum_likes;
create policy forum_likes_insert on public.forum_likes
    for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists forum_likes_delete on public.forum_likes;
create policy forum_likes_delete on public.forum_likes
    for delete to authenticated
    using (user_id = auth.uid());

drop policy if exists forum_hearts_read on public.forum_hearts;
create policy forum_hearts_read on public.forum_hearts
    for select using (true);

drop policy if exists forum_hearts_insert on public.forum_hearts;
create policy forum_hearts_insert on public.forum_hearts
    for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists forum_hearts_delete on public.forum_hearts;
create policy forum_hearts_delete on public.forum_hearts
    for delete to authenticated
    using (user_id = auth.uid());

-- Reports: a signed-in member may file one report per target.
drop policy if exists forum_reports_insert on public.forum_reports;
create policy forum_reports_insert on public.forum_reports
    for insert to authenticated
    with check (reporter_id = auth.uid());

drop policy if exists forum_reports_read_own on public.forum_reports;
create policy forum_reports_read_own on public.forum_reports
    for select to authenticated
    using (reporter_id = auth.uid());

grant select on public.forum_posts to anon, authenticated;
grant insert, update, delete on public.forum_posts to authenticated;
grant select on public.forum_comments to anon, authenticated;
grant insert, delete on public.forum_comments to authenticated;
grant select on public.forum_likes to anon, authenticated;
grant insert, delete on public.forum_likes to authenticated;
grant select on public.forum_hearts to anon, authenticated;
grant insert, delete on public.forum_hearts to authenticated;
grant insert, select on public.forum_reports to authenticated;
