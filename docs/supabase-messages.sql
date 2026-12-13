-- Apply after supabase-community.sql. Account and relationship IDs in history
-- are snapshots. Removing a friendship must never erase a conversation.
create table if not exists public.dm_messages (
    id bigint generated always as identity primary key,
    sender_id uuid not null,
    recipient_id uuid not null,
    body text not null check (
        char_length(body) between 1 and 2000 and
        btrim(body, U&'\0009\000A\000B\000C\000D\0020\0085\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> ''
    ),
    request_id uuid not null,
    created_at timestamptz not null default clock_timestamp(),
    friendship_id uuid not null,
    check (sender_id <> recipient_id),
    unique (sender_id, request_id)
);
create index if not exists dm_messages_pair on public.dm_messages
    (least(sender_id, recipient_id), greatest(sender_id, recipient_id), id desc);
create index if not exists dm_messages_incoming on public.dm_messages (recipient_id, sender_id, id desc);
create index if not exists dm_messages_outgoing on public.dm_messages (sender_id, recipient_id, id desc);

create table if not exists public.dm_reads (
    reader_id uuid not null,
    peer_id uuid not null,
    read_id bigint not null,
    shared_friendship_id uuid,
    shared_id bigint,
    primary key (reader_id, peer_id),
    check (reader_id <> peer_id and shared_id <= read_id)
);

create table if not exists public.dm_visibility (
    user_id uuid primary key references auth.users on delete cascade,
    visible boolean not null
);
create table if not exists public.dm_leases (
    user_id uuid references public.dm_visibility on delete cascade,
    session_id uuid,
    heartbeat timestamptz not null,
    primary key (user_id, session_id)
);

alter table public.dm_messages enable row level security;
alter table public.dm_reads enable row level security;
alter table public.dm_visibility enable row level security;
alter table public.dm_leases enable row level security;
revoke all on public.dm_messages, public.dm_reads, public.dm_visibility, public.dm_leases
    from public, anon, authenticated;
revoke all on sequence public.dm_messages_id_seq from public, anon, authenticated;
grant select on public.dm_messages, public.dm_reads to authenticated;
drop policy if exists dm_participants on public.dm_messages;
create policy dm_participants on public.dm_messages for select to authenticated
    using ((select auth.uid()) in (sender_id, recipient_id));
drop policy if exists dm_own_reads on public.dm_reads;
create policy dm_own_reads on public.dm_reads for select to authenticated
    using ((select auth.uid()) = reader_id);

create or replace function public.dm_send(p_peer uuid, p_body text, p_request uuid)
returns public.dm_messages language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    relationship uuid;
    msg public.dm_messages;
begin
    if me is null or p_peer is null or me = p_peer then
        raise exception 'Invalid participants' using errcode = '42501';
    end if;
    -- Both directions and removal contend on the same row before nextval().
    select id into relationship from public.friendships
    where least(requester_id, addressee_id) = least(me, p_peer)
      and greatest(requester_id, addressee_id) = greatest(me, p_peer)
      and status = 'accepted' for update;
    if not found then
        raise exception 'Friendship required' using errcode = '42501';
    end if;
    insert into public.dm_messages (sender_id, recipient_id, body, request_id, friendship_id)
    values (me, p_peer, p_body, p_request, relationship)
    on conflict (sender_id, request_id) do nothing returning * into msg;
    if not found then
        select * into msg from public.dm_messages
        where sender_id = me and request_id = p_request;
        if not found or msg.recipient_id <> p_peer or msg.body <> p_body then
            raise exception 'Request already used' using errcode = '22023';
        end if;
    end if;
    return msg;
end $$;

create or replace function public.dm_read(p_peer uuid, p_id bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    relationship uuid;
    cursor_id bigint;
begin
    if me is null or p_peer is null or me = p_peer then
        raise exception 'Invalid participants' using errcode = '42501';
    end if;
    select friendship_id into relationship from public.dm_messages
    where id = p_id and least(sender_id, recipient_id) = least(me, p_peer)
      and greatest(sender_id, recipient_id) = greatest(me, p_peer);
    if not found then
        raise exception 'Invalid conversation cursor' using errcode = '22023';
    end if;
    -- A read of older history can only advance the private cursor. Lock the
    -- matching relationship until commit if this receipt can be shared.
    perform 1 from public.friendships where id = relationship and status = 'accepted'
      and least(requester_id, addressee_id) = least(me, p_peer)
      and greatest(requester_id, addressee_id) = greatest(me, p_peer) for share;
    if not found then relationship := null; end if;
    insert into public.dm_reads as r (reader_id, peer_id, read_id, shared_friendship_id, shared_id)
    values (me, p_peer, p_id, relationship, case when relationship is not null then p_id end)
    on conflict (reader_id, peer_id) do update set
        read_id = excluded.read_id,
        shared_friendship_id = excluded.shared_friendship_id,
        shared_id = excluded.shared_id
    where r.read_id < excluded.read_id returning read_id into cursor_id;
    if not found then
        select read_id into cursor_id from public.dm_reads where reader_id = me and peer_id = p_peer;
    end if;
    return cursor_id;
end $$;

create or replace function public.dm_inbox()
returns table (peer_id uuid, last_body text, last_at timestamptz, unread bigint,
               read_id bigint, seen_id bigint, friendship_id uuid)
language sql stable security definer set search_path = '' as $$
    with caller as (select auth.uid() as me), latest as (
        select case when sender_id = me then recipient_id else sender_id end as peer,
               max(id) as last_id
        from public.dm_messages cross join caller where me in (sender_id, recipient_id)
        group by 1
    )
    select l.peer, m.body, m.created_at,
           (select count(*) from public.dm_messages i where i.recipient_id = me
            and i.sender_id = l.peer and i.id > coalesce(mine.read_id, 0)),
           coalesce(mine.read_id, 0), coalesce(theirs.shared_id, 0), f.id
    from caller cross join latest l
    join public.dm_messages m on m.id = l.last_id
    left join public.friendships f on f.status = 'accepted'
        and least(f.requester_id, f.addressee_id) = least(me, l.peer)
        and greatest(f.requester_id, f.addressee_id) = greatest(me, l.peer)
    left join public.dm_reads mine on mine.reader_id = me and mine.peer_id = l.peer
    left join public.dm_reads theirs on theirs.reader_id = l.peer and theirs.peer_id = me
        and theirs.shared_friendship_id = f.id
    order by m.created_at desc, m.id desc
$$;

create or replace function public.dm_presence(p_visible boolean default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    device uuid := (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id')::uuid;
    enabled boolean;
begin
    if me is null then raise exception 'Login required' using errcode = '42501'; end if;
    -- Serialize explicit toggles and passive renewals on the account row.
    if p_visible is null then
        select visible into enabled from public.dm_visibility where user_id = me for update;
        if not coalesce(enabled, false) then return false; end if;
    else
        insert into public.dm_visibility (user_id, visible) values (me, p_visible)
        on conflict (user_id) do update set visible = excluded.visible;
    end if;
    delete from public.dm_leases where user_id = me
        and (p_visible is false or heartbeat < clock_timestamp() - interval '150 seconds');
    if p_visible is false then return false; end if;
    insert into public.dm_leases (user_id, session_id, heartbeat)
    values (me, coalesce(device, me), clock_timestamp())
    on conflict (user_id, session_id) do update set heartbeat = excluded.heartbeat;
    return true;
end $$;

create or replace function public.dm_online() returns table (peer_id uuid)
language sql stable security definer set search_path = '' as $$
    select v.user_id from public.friendships f
    join public.dm_visibility v on v.user_id = case when f.requester_id = auth.uid()
        then f.addressee_id else f.requester_id end
    where auth.uid() in (f.requester_id, f.addressee_id) and f.status = 'accepted' and v.visible
      and exists (select 1 from public.dm_leases l where l.user_id = v.user_id
          and l.heartbeat >= coalesce(f.responded_at, f.created_at)
          and l.heartbeat >= statement_timestamp() - interval '150 seconds')
$$;

revoke all on function public.dm_send(uuid,text,uuid), public.dm_read(uuid,bigint),
    public.dm_inbox(), public.dm_presence(boolean), public.dm_online() from public, anon;
grant execute on function public.dm_send(uuid,text,uuid), public.dm_read(uuid,bigint),
    public.dm_inbox(), public.dm_presence(boolean), public.dm_online() to authenticated;

-- Supabase owns the publication and its event flags. Messages are append-only.
-- Readers subscribe only to their own cursor and refresh dm_inbox for receipts.
do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
        if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                       and schemaname = 'public' and tablename = 'dm_messages') then
            alter publication supabase_realtime add table public.dm_messages;
        end if;
        if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                       and schemaname = 'public' and tablename = 'dm_reads') then
            alter publication supabase_realtime add table public.dm_reads;
        end if;
    end if;
end $$;
