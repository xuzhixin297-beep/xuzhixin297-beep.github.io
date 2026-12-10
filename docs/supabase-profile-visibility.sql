-- Profile visibility: who may see the bio, the join date and the activity
-- numbers on a reader's public card. Run in the Supabase SQL editor after
-- docs/supabase-community.sql. Re-runnable.

-- 1) Visibility settings -----------------------------------------------------
-- Every section is one of: 'everyone' | 'friends' | 'only_me'.
alter table public.profiles
    add column if not exists profile_visibility jsonb not null
    default '{"bio": "everyone", "joined": "everyone", "activity": "friends"}'::jsonb;

-- The friends/search views keep only what every signed-in reader may see.
-- The bio is served by profile_card() instead, where the viewer's relationship
-- with the profile owner is known.
drop view if exists public.public_profiles;
create view public.public_profiles
with (security_invoker = false) as
select
    p.id,
    coalesce(
        nullif(p.display_name, ''),
        nullif(u.raw_user_meta_data ->> 'display_name', ''),
        'Member'
    ) as display_name,
    coalesce(
        nullif(p.avatar_url, ''),
        nullif(u.raw_user_meta_data ->> 'avatar_url', '')
    ) as avatar_url
from public.profiles p
join auth.users u on u.id = p.id;

revoke all on public.public_profiles from anon;
grant select on public.public_profiles to authenticated;

-- 2) One profile card, gated by the viewer --------------------------------
create or replace function public.profile_card(target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    viewer uuid := auth.uid();
    p record;
    meta record;
    is_self boolean := false;
    is_friend boolean := false;
    vis jsonb;
    bio_scope text;
    joined_scope text;
    activity_scope text;
    can_bio boolean;
    can_joined boolean;
    can_activity boolean;
    posts integer := 0;
    comments integer := 0;
    submissions integer := 0;
begin
    select * into p from public.profiles where id = target;
    if not found then
        return null;
    end if;

    select u.raw_user_meta_data, u.created_at
      into meta
      from auth.users u
     where u.id = target;

    is_self := viewer is not null and viewer = target;
    if viewer is not null and not is_self then
        is_friend := exists (
            select 1
              from public.friendships f
             where f.status = 'accepted'
               and (
                    (f.requester_id = viewer and f.addressee_id = target)
                 or (f.requester_id = target and f.addressee_id = viewer)
               )
        );
    end if;

    vis := coalesce(
        p.profile_visibility,
        '{"bio": "everyone", "joined": "everyone", "activity": "friends"}'::jsonb
    );
    bio_scope := coalesce(vis ->> 'bio', 'everyone');
    joined_scope := coalesce(vis ->> 'joined', 'everyone');
    activity_scope := coalesce(vis ->> 'activity', 'friends');

    can_bio := is_self or bio_scope = 'everyone' or (bio_scope = 'friends' and is_friend);
    can_joined := is_self or joined_scope = 'everyone' or (joined_scope = 'friends' and is_friend);
    can_activity := is_self or activity_scope = 'everyone' or (activity_scope = 'friends' and is_friend);

    if can_activity then
        if to_regclass('public.forum_posts') is not null then
            select count(*) into posts from public.forum_posts
             where author_id = target and is_hidden = false;
        end if;
        -- Comments are hard-deleted, not soft-hidden, so there is no is_hidden
        -- column on public.forum_comments (posts do have one, and keep it).
        if to_regclass('public.forum_comments') is not null then
            select count(*) into comments from public.forum_comments
             where author_id = target;
        end if;
        if to_regclass('public.journal_submissions') is not null then
            select count(*) into submissions from public.journal_submissions
             where author_id = target and status = 'approved';
        end if;
    end if;

    return jsonb_build_object(
        'id', target,
        'display_name', coalesce(
            nullif(p.display_name, ''),
            nullif(meta.raw_user_meta_data ->> 'display_name', ''),
            'Member'
        ),
        'avatar_url', coalesce(
            nullif(p.avatar_url, ''),
            nullif(meta.raw_user_meta_data ->> 'avatar_url', '')
        ),
        'bio', case when can_bio then nullif(p.bio, '') else null end,
        'joined_at', case when can_joined then meta.created_at else null end,
        'relationship', case
            when is_self then 'self'
            when is_friend then 'friend'
            else 'stranger'
        end,
        'visibility', jsonb_build_object(
            'bio', bio_scope,
            'joined', joined_scope,
            'activity', activity_scope
        ),
        'hidden', jsonb_build_object(
            'bio', not can_bio,
            'joined', not can_joined,
            'activity', not can_activity
        ),
        'stats', case when can_activity then jsonb_build_object(
            'posts', posts,
            'comments', comments,
            'submissions', submissions
        ) else null end
    );
end;
$$;

grant execute on function public.profile_card(uuid) to anon, authenticated;

-- Batch variant for lists (friend roster, search results).
create or replace function public.profile_cards(targets uuid[])
returns table (id uuid, card jsonb)
language sql
stable
security definer
set search_path = public
as $$
    select t as id, public.profile_card(t) as card
      from unnest(targets) as t;
$$;

grant execute on function public.profile_cards(uuid[]) to authenticated;

-- 3) Readers may edit their own visibility ---------------------------------
drop policy if exists "profiles_update_own_visibility" on public.profiles;
create policy "profiles_update_own_visibility" on public.profiles
    for update using (auth.uid() = id)
    with check (auth.uid() = id);

-- RLS decides *which rows* a reader may update; these column grants decide
-- *which columns*. Without them a member could update their own `role` to
-- 'owner' and unlock the review queue.
do $$
declare
    allowed text;
begin
    select string_agg(quote_ident(c), ', ')
      into allowed
      from unnest(array[
          'display_name',
          'avatar_url',
          'bio',
          'profile_visibility',
          'language_preference'
      ]) as c
     where exists (
         select 1
           from information_schema.columns ic
          where ic.table_schema = 'public'
            and ic.table_name = 'profiles'
            and ic.column_name = c
     );

    execute 'revoke update on public.profiles from authenticated';
    execute format('grant update (%s) on public.profiles to authenticated', allowed);
end $$;

-- 4) Let public journal entries link back to their author ------------------
drop view if exists public.public_journal;
create view public.public_journal
with (security_invoker = false) as
select
    s.id,
    s.section,
    s.title,
    s.abstract,
    s.body,
    s.author_id,
    coalesce(s.author_name, 'A reader') as author_name,
    s.author_avatar,
    coalesce(s.reviewed_at, s.created_at) as published_at
from public.journal_submissions s
where s.status = 'approved';

revoke all on public.public_journal from anon;
grant select on public.public_journal to anon, authenticated;