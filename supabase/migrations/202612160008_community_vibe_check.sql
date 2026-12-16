alter table public.crm_tickets
  add column if not exists description text not null default '';

create table if not exists public.community_vibe_ratings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  unique (user_id, plan_id)
);

alter table public.community_vibe_ratings enable row level security;
revoke all on public.community_vibe_ratings from anon, authenticated;
grant all on public.community_vibe_ratings to service_role;
