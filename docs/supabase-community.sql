-- Community layer: profile bios, friendships, and journal submissions.
-- Run this in the Supabase SQL Editor (after supabase-forum.sql).
-- It is written to be re-runnable.

-- 1) Public profile fields ---------------------------------------------------
-- Older projects only created the columns they needed, so add the rest here
-- before the view below starts referring to them.
alter table public.profiles add column if not exists display_name text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists role text not null default 'member';

-- A projection that exposes only what other signed-in readers need. Going
-- through a view keeps email, role bookkeeping and timestamps out of reach of
-- the ordinary friends UI without relying on column grants (which RLS cannot
-- express).
create or replace view public.public_profiles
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
    ) as avatar_url,
    p.bio
from public.profiles p
join auth.users u on u.id = p.id;

revoke all on public.public_profiles from anon;
grant select on public.public_profiles to authenticated;

-- 2) Friendships -------------------------------------------------------------
create table if not exists public.friendships (
    id uuid primary key default gen_random_uuid(),
    requester_id uuid not null references auth.users (id) on delete cascade,
    addressee_id uuid not null references auth.users (id) on delete cascade,
    status text not null default 'pending'
        check (status in ('pending', 'accepted', 'declined')),
    created_at timestamptz not null default now(),
    responded_at timestamptz,
    constraint friendships_no_self check (requester_id <> addressee_id)
);

-- Existing requests have no message. Require one only on new inserts so
-- recipients can still respond to those earlier requests without a backfill.
alter table public.friendships add column if not exists request_message text;

create or replace function public.guard_friendship()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
    if tg_op = 'INSERT' then
        -- Match JavaScript String.trim() including non-ASCII whitespace.
        new.request_message := btrim(new.request_message,
            U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
        if new.request_message is null or char_length(new.request_message) not between 1 and 100 then
            raise exception 'Friend request message must contain 1–100 characters' using errcode = '23514';
        end if;
        new.id := gen_random_uuid();
        new.created_at := now();
        new.responded_at := null;
    else
        if old.addressee_id is distinct from auth.uid() or old.status <> 'pending'
            or new.status not in ('accepted', 'declined')
            or (new.id, new.requester_id, new.addressee_id, new.request_message, new.created_at)
               is distinct from (old.id, old.requester_id, old.addressee_id, old.request_message, old.created_at) then
            raise exception 'Invalid friendship update' using errcode = '42501';
        end if;
        new.responded_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists guard_friendship on public.friendships;
create trigger guard_friendship before insert or update on public.friendships
    for each row execute function public.guard_friendship();

-- One relationship per pair, in either direction.
create unique index if not exists friendships_pair_unique
    on public.friendships (
        least(requester_id, addressee_id),
        greatest(requester_id, addressee_id)
    );

alter table public.friendships enable row level security;

drop policy if exists "friendships_select_participants" on public.friendships;
create policy "friendships_select_participants" on public.friendships
    for select using (auth.uid() in (requester_id, addressee_id));

drop policy if exists "friendships_insert_own_request" on public.friendships;
create policy "friendships_insert_own_request" on public.friendships
    for insert with check (requester_id = auth.uid() and status = 'pending');

drop policy if exists "friendships_update_participants" on public.friendships;
create policy "friendships_update_participants" on public.friendships
    for update using (auth.uid() = addressee_id and status = 'pending')
    with check (auth.uid() = addressee_id and status in ('accepted', 'declined'));

drop policy if exists "friendships_delete_participants" on public.friendships;
create policy "friendships_delete_participants" on public.friendships
    for delete using (auth.uid() in (requester_id, addressee_id));

-- 3) Journal submissions -----------------------------------------------------
create table if not exists public.journal_submissions (
    id uuid primary key default gen_random_uuid(),
    author_id uuid not null references auth.users (id) on delete cascade,
    author_name text,
    author_avatar text,
    section text not null default 'essay'
        check (section in ('essay', 'question', 'reflection')),
    title text not null,
    abstract text not null,
    body text not null,
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected')),
    review_note text,
    reviewed_at timestamptz,
    reviewed_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint journal_submissions_title_len
        check (char_length(title) between 5 and 200),
    constraint journal_submissions_abstract_len
        check (char_length(abstract) between 40 and 800),
    constraint journal_submissions_body_len
        check (char_length(body) between 200 and 60000)
);

create index if not exists journal_submissions_status_idx
    on public.journal_submissions (status, created_at desc);

create or replace function public.journal_submissions_touch()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists journal_submissions_touch on public.journal_submissions;
create trigger journal_submissions_touch
    before update on public.journal_submissions
    for each row execute function public.journal_submissions_touch();

-- Moderator check. SECURITY DEFINER so the policy can read profiles.role even
-- though ordinary readers cannot.
create or replace function public.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.profiles p
        where p.id = auth.uid() and p.role in ('owner', 'admin')
    );
$$;

alter table public.journal_submissions enable row level security;

-- Authors read their own submissions; moderators read everything.
drop policy if exists "journal_submissions_select_own" on public.journal_submissions;
create policy "journal_submissions_select_own" on public.journal_submissions
    for select using (author_id = auth.uid() or public.is_moderator());

-- Submissions always start pending.
drop policy if exists "journal_submissions_insert_own" on public.journal_submissions;
create policy "journal_submissions_insert_own" on public.journal_submissions
    for insert with check (author_id = auth.uid() and status = 'pending');

-- Authors may edit while their piece is still pending.
drop policy if exists "journal_submissions_update_own_pending" on public.journal_submissions;
create policy "journal_submissions_update_own_pending" on public.journal_submissions
    for update using (author_id = auth.uid() and status = 'pending')
    with check (author_id = auth.uid() and status = 'pending');

-- Moderators may decide on any submission.
drop policy if exists "journal_submissions_update_moderator" on public.journal_submissions;
create policy "journal_submissions_update_moderator" on public.journal_submissions
    for update using (public.is_moderator())
    with check (public.is_moderator());

drop policy if exists "journal_submissions_delete_own_pending" on public.journal_submissions;
create policy "journal_submissions_delete_own_pending" on public.journal_submissions
    for delete using (author_id = auth.uid() and status = 'pending');

-- Published pieces, readable by anyone (the static build uses this to render
-- approved submissions at build time).
create or replace view public.public_journal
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

-- 4) Make yourself the editor ------------------------------------------------
-- Reviewing submissions requires the owner or admin role. Replace the address
-- with the account you sign in with, then run this once:
--
--   update public.profiles
--      set role = 'owner'
--    where id = (select id from auth.users where email = 'you@example.com');
--
-- Check it took: select id, role from public.profiles;
