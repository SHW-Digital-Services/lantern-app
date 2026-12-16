create table if not exists public.supporter_memberships (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  stripe_subscription_id text not null unique,
  stripe_price_id text,
  status text not null,
  current_period_end timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.supporter_memberships enable row level security;
drop policy if exists "Members can read their own supporter status" on public.supporter_memberships;
create policy "Members can read their own supporter status"
  on public.supporter_memberships for select to authenticated
  using (auth.uid() = user_id);

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  preferences jsonb not null default '{"soberFriendly":false,"walkInBuddy":false,"stepFree":false}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;
drop policy if exists "Members can manage their own discovery preferences" on public.user_preferences;
create policy "Members can manage their own discovery preferences"
  on public.user_preferences for all to authenticated
  using (
    auth.uid() = user_id
    and exists (
      select 1 from public.supporter_memberships m
      where m.user_id = auth.uid()
        and m.status in ('active', 'trialing')
        and m.current_period_end > now()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.supporter_memberships m
      where m.user_id = auth.uid()
        and m.status in ('active', 'trialing')
        and m.current_period_end > now()
    )
  );

create table if not exists public.supporter_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  message text not null check (char_length(message) between 3 and 2000),
  created_at timestamptz not null default now()
);

alter table public.supporter_feedback enable row level security;
drop policy if exists "Supporters can read the feedback group" on public.supporter_feedback;
create policy "Supporters can read the feedback group"
  on public.supporter_feedback for select to authenticated
  using (
    exists (
      select 1 from public.supporter_memberships m
      where m.user_id = auth.uid()
        and m.status in ('active', 'trialing')
        and m.current_period_end > now()
    )
  );
drop policy if exists "Supporters can post feedback" on public.supporter_feedback;
create policy "Supporters can post feedback"
  on public.supporter_feedback for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.supporter_memberships m
      where m.user_id = auth.uid()
        and m.status in ('active', 'trialing')
        and m.current_period_end > now()
    )
  );
