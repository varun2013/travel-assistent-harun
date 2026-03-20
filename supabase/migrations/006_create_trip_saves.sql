-- Migration: Create trip_saves table for saved/bookmarked trips
-- Run this in Supabase SQL Editor or via supabase db push

create table if not exists public.trip_saves (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  trip_id    bigint not null references public.trips(id) on delete cascade,
  created_at timestamptz default now(),
  unique (user_id, trip_id)
);

-- Enable RLS
alter table public.trip_saves enable row level security;

-- Users can only see their own saves
create policy "Users can view own saves"
  on public.trip_saves for select
  using (auth.uid() = user_id);

-- Users can insert their own saves
create policy "Users can insert own saves"
  on public.trip_saves for insert
  with check (auth.uid() = user_id);

-- Users can delete their own saves
create policy "Users can delete own saves"
  on public.trip_saves for delete
  using (auth.uid() = user_id);

-- Index for fast lookups
create index if not exists idx_trip_saves_user_id on public.trip_saves(user_id);
create index if not exists idx_trip_saves_trip_id on public.trip_saves(trip_id);
