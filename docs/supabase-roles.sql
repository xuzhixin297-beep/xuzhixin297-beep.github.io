-- ============================================================
-- 头衔 / 角色系统 (Roles)
--   站长 owner  >  管理员 admin  >  普通会员 member
-- 在 Supabase 后台 → SQL Editor 粘贴执行一次即可（幂等，可重复运行）
--
-- 说明：
--   1. 给 profiles 表新增 role 列（默认 member）
--   2. 限定合法角色值
--   3. 数据库级强制「全站只有一名站长」（部分唯一索引）
--   4. 注册时按邮箱自动授衔：站长邮箱 → owner，其余 → member
--   5. 允许登录用户读取自己的 profile（含 role），供未来 UI / 权限判断
-- ============================================================

-- 1) profiles 增加 role 列（默认普通会员）
alter table public.profiles
    add column if not exists role text not null default 'member';

-- 2) 限定合法角色值
alter table public.profiles
    drop constraint if exists profiles_role_check;
alter table public.profiles
    add constraint profiles_role_check
    check (role in ('owner', 'admin', 'member'));

-- 3) 全站唯一站长（数据库级强制，最多只能有 1 个 owner）
create unique index if not exists profiles_single_owner
    on public.profiles (role)
    where role = 'owner';

-- 4) 注册时自动授衔：站长邮箱 → owner，其余 → member
--    （替换之前的 handle_new_user，保留自动建 profile 的能力）
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id, email, role)
    values (
        new.id,
        new.email,
        case
            when lower(trim(new.email)) = 'xuzhixin297@gmail.com' then 'owner'
            else 'member'
        end
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

-- 5) 允许登录用户读取自己的 profile（含 role）
--    未来「管理员看到所有用户」等更宽的读权限，再另加 policy
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
    for select
    using (auth.uid() = id);
