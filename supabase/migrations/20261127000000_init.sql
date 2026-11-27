-- Collider schema. Only the Edge Function (service role) reads and writes these tables.

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  context_paragraph text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  url_hash text not null unique,
  title text not null default '',
  source text not null default '',
  author text not null default '',
  published_at text not null default '',
  summary_md text not null,
  context_used text not null default '',
  model text not null default '',
  device text not null check (device in ('laptop', 'iphone', 'tablet')),
  saved_at timestamptz not null default now(),
  synced_to_obsidian_at timestamptz
);

create index if not exists notes_unsynced_idx on public.notes (saved_at) where synced_to_obsidian_at is null;

-- RLS on with no policies: the anon and authenticated roles get nothing.
alter table public.settings enable row level security;
alter table public.notes enable row level security;
