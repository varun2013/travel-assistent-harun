-- Migration: Create trip_likes table for liked/hearted trips
-- Run this in Supabase SQL Editor or via supabase db push

create table if not exists public.trip_likes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  trip_id    bigint not null references public.trips(id) on delete cascade,
  created_at timestamptz default now(),
  unique (user_id, trip_id)
);

-- Enable RLS
alter table public.trip_likes enable row level security;

-- Users can only see their own likes
create policy "Users can view own likes"
  on public.trip_likes for select
  using (auth.uid() = user_id);

-- Users can insert their own likes
create policy "Users can insert own likes"
  on public.trip_likes for insert
  with check (auth.uid() = user_id);

-- Users can delete their own likes
create policy "Users can delete own likes"
  on public.trip_likes for delete
  using (auth.uid() = user_id);

-- Index for fast lookups
create index if not exists idx_trip_likes_user_id on public.trip_likes(user_id);
create index if not exists idx_trip_likes_trip_id on public.trip_likes(trip_id);
