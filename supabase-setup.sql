-- Run this once in your Supabase Dashboard -> SQL Editor

create table if not exists public.tracker_rooms (
  room_id text primary key,
  lat double precision not null,
  lng double precision not null,
  speed double precision,
  heading double precision,
  accuracy double precision,
  status text not null default 'driving',
  note text not null default '',
  battery integer,
  trail jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Enable Realtime broadcasts for this table
alter publication supabase_realtime add table public.tracker_rooms;

-- Allow static client reads/writes for your private roomCode.
-- Keep your roomCode long and hard to guess (e.g., "kim-home-94x7k2").
alter table public.tracker_rooms enable row level security;

create policy "Allow public read by room"
  on public.tracker_rooms
  for select
  using (true);

create policy "Allow public upsert by room"
  on public.tracker_rooms
  for insert
  with check (true);

create policy "Allow public update by room"
  on public.tracker_rooms
  for update
  using (true)
  with check (true);
