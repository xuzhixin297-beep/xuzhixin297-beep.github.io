-- 在 supabase-setup.sql 和 supabase-roles.sql 之后执行，可重复运行。
-- 反馈仅供已验证的站长阅读；提交时使用 insert，不要追加 select。
create or replace function public.is_feedback_owner()
returns boolean
language sql stable security definer
set search_path = ''
as $$
    select exists (
        select 1
        from auth.users u join public.profiles p on p.id = u.id
        where u.id = auth.uid()
          and lower(u.email) = 'xuzhixin297@gmail.com'
          and u.email_confirmed_at is not null
          and p.role = 'owner'
    );
$$;

revoke all on function public.is_feedback_owner() from public, anon, authenticated;
grant execute on function public.is_feedback_owner() to authenticated;

create table if not exists public.page_feedback (
    id uuid primary key default gen_random_uuid(),
    created_at timestamptz not null default now(),
    reporter_id uuid default auth.uid() references auth.users(id) on delete set null,
    page_path text not null check (
        -- 站内路径允许 Unicode 和百分号编码，仅保留文章 id 参数。
        page_path ~ '^/([^%?#\\[:cntrl:]]|%[[:xdigit:]]{2})*(\?id=[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})?$'
        and page_path !~* '^/(/|%2f)'
        and page_path !~* '%([01][0-9a-f]|7f|5c)'
    ),
    category text not null check (category in ('typo', 'translation', 'display', 'link', 'other')),
    details text not null default '' check (char_length(details) <= 2000),
    quote text not null default '' check (char_length(quote) <= 500),
    quote_start integer check (quote_start >= 0),
    check (category <> 'other' or details ~ '[^[:space:]\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]')
);

alter table public.page_feedback enable row level security;
revoke all on public.page_feedback from public, anon, authenticated;
grant insert (page_path, category, details, quote, quote_start) on public.page_feedback to authenticated;
grant select on public.page_feedback to authenticated;

drop policy if exists feedback_submit on public.page_feedback;
create policy feedback_submit on public.page_feedback for insert to authenticated
    with check (reporter_id = (select auth.uid()));

drop policy if exists feedback_owner_read on public.page_feedback;
create policy feedback_owner_read on public.page_feedback for select to authenticated
    using ((select public.is_feedback_owner()));

-- A resolution is itself the notification. No second write or DM friendship required.
alter table public.page_feedback
    add column if not exists viewed_at timestamptz,
    add column if not exists resolved_at timestamptz,
    add column if not exists notice_read_at timestamptz;
create index if not exists feedback_unseen on public.page_feedback (id) where viewed_at is null;
create index if not exists feedback_notices on public.page_feedback (reporter_id, resolved_at desc) where resolved_at is not null;

create or replace function public.feedback_review(p_id uuid, p_resolve boolean default false)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
    if not public.is_feedback_owner() then return false; end if;
    update public.page_feedback set viewed_at = coalesce(viewed_at, now()),
        resolved_at = case when p_resolve then coalesce(resolved_at, now()) else resolved_at end
    where id = p_id;
    return found;
end;
$$;

create or replace function public.feedback_badges()
returns jsonb language sql stable security definer set search_path = '' as $$
    select jsonb_build_object(
        'unseen', case when public.is_feedback_owner() then
            (select count(*) from public.page_feedback where viewed_at is null) else 0 end,
        'unread', (select count(*) from public.page_feedback where reporter_id = auth.uid()
            and resolved_at is not null and notice_read_at is null));
$$;

create or replace function public.feedback_notices()
returns table(id uuid, page_path text, created_at timestamptz, resolved_at timestamptz, notice_read_at timestamptz)
language sql stable security definer set search_path = '' as $$
    select f.id, f.page_path, f.created_at, f.resolved_at, f.notice_read_at
    from public.page_feedback f where f.reporter_id = auth.uid() and f.resolved_at is not null
    order by (f.notice_read_at is null) desc, f.resolved_at desc, f.id desc;
$$;

create or replace function public.feedback_ack(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
    update public.page_feedback set notice_read_at = coalesce(notice_read_at, now())
    where id = p_id and reporter_id = auth.uid() and resolved_at is not null;
    return found;
end;
$$;

revoke all on function public.feedback_review(uuid,boolean), public.feedback_badges(), public.feedback_notices(), public.feedback_ack(uuid) from public, anon, authenticated;
grant execute on function public.feedback_review(uuid,boolean), public.feedback_badges(), public.feedback_notices(), public.feedback_ack(uuid) to authenticated;
