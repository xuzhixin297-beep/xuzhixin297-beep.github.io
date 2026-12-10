-- Extend profiles table to support user display name and avatar
-- Run this in Supabase SQL Editor after supabase-roles.sql

-- Add display_name and avatar_url columns if they don't exist
alter table public.profiles
add column if not exists display_name varchar(32),
add column if not exists avatar_url text,
add column if not exists language_preference text not null default 'en';

-- Create policy to allow users to SELECT their own profile
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

-- Create policy to allow users to UPDATE their own profile (display_name, avatar_url)
-- Role should not be updatable by the user
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()));

-- Ensure RLS is enabled
alter table public.profiles enable row level security;
