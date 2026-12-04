-- ============================================================
-- Supabase 建表脚本
-- 在 Supabase 后台 → SQL Editor 里粘贴执行一次即可
-- 作用：给每个注册用户自动建一行 profiles 记录（存昵称等资料）
-- ============================================================

create table if not exists public.profiles (
    id           uuid primary key references auth.users(id) on delete cascade,
    email        text,
    display_name text,
    created_at   timestamptz not null default now()
);

-- 新用户注册后自动插入一条 profile
create or replace function public.handle_new_user()
returns trigger as $$
begin
    insert into public.profiles (id, email)
    values (new.id, new.email)
    on conflict (id) do nothing;
    return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
