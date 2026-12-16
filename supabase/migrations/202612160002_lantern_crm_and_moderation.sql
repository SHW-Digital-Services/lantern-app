-- Core community data and staff-only CRM records for Lantern.
-- Private CRM tables are accessed only through authenticated server routes.

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  city_id text not null,
  host_id uuid not null references auth.users(id) on delete cascade,
  host_name text not null,
  title text not null default 'Community plan',
  host_pronouns text not null default 'they/them',
  is_ambassador boolean not null default false,
  neighborhood text not null,
  exact_meeting_spot text not null,
  starts_at_label text not null,
  max_spots integer not null default 6 check (max_spots between 2 and 100),
  is_sober_friendly boolean not null default false,
  plan_type text not null check (plan_type in ('micro_meetup', 'walk_in_buddy')),
  accessibility_note text not null default '',
  moderation_status text not null default 'pending' check (moderation_status in ('pending', 'approved', 'rejected')),
  moderation_note text,
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.safe_spaces (
  id uuid primary key default gen_random_uuid(),
  city_id text not null,
  name text not null,
  neighborhood text not null,
  category text not null,
  safety_tags text[] not null default '{}',
  vouch_count integer not null default 0 check (vouch_count >= 0),
  is_verified_partner boolean not null default false,
  description text not null default '',
  submitted_by uuid references auth.users(id) on delete set null,
  moderation_status text not null default 'pending' check (moderation_status in ('pending', 'approved', 'rejected')),
  moderation_note text,
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.plan_attendees (
  plan_id uuid not null references public.plans(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);

create table if not exists public.safe_space_vouches (
  safe_space_id uuid not null references public.safe_spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (safe_space_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_type text not null check (room_type in ('cohort', 'team')),
  room_id text not null,
  sender_name text not null,
  sender_id uuid references auth.users(id) on delete set null,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.crm_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'staff', 'support')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 180),
  description text not null default '',
  customer_id uuid references auth.users(id) on delete set null,
  assigned_to uuid references auth.users(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'cancelled')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  starts_at timestamptz,
  due_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  email text not null,
  source text not null default 'support',
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (email)
);

create table if not exists public.crm_tickets (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid references public.crm_contacts(id) on delete set null,
  customer_id uuid references auth.users(id) on delete set null,
  subject text not null check (char_length(subject) between 1 and 240),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  assigned_to uuid references auth.users(id) on delete set null,
  escalated_at timestamptz,
  attachment_urls text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_communications (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references auth.users(id) on delete set null,
  contact_id uuid references public.crm_contacts(id) on delete set null,
  ticket_id uuid references public.crm_tickets(id) on delete set null,
  staff_id uuid references auth.users(id) on delete set null,
  channel text not null check (channel in ('note', 'email', 'phone', 'ticket')),
  direction text not null default 'internal' check (direction in ('inbound', 'outbound', 'internal')),
  subject text not null default '',
  body text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.crm_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  stripe_price_id text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_email_signatures (
  user_id uuid primary key references auth.users(id) on delete cascade,
  signature text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists plans_city_status_created_idx on public.plans(city_id, moderation_status, created_at desc);
create index if not exists safe_spaces_city_status_idx on public.safe_spaces(city_id, moderation_status);
create index if not exists crm_tasks_assignee_due_idx on public.crm_tasks(assigned_to, due_at);
create index if not exists crm_tickets_status_created_idx on public.crm_tickets(status, created_at desc);
create index if not exists crm_communications_customer_created_idx on public.crm_communications(customer_id, created_at desc);
create index if not exists crm_audit_log_created_idx on public.crm_audit_log(created_at desc);

alter table public.plans enable row level security;
alter table public.safe_spaces enable row level security;
alter table public.plan_attendees enable row level security;
alter table public.safe_space_vouches enable row level security;
alter table public.messages enable row level security;
alter table public.crm_staff enable row level security;
alter table public.crm_tasks enable row level security;
alter table public.crm_contacts enable row level security;
alter table public.crm_tickets enable row level security;
alter table public.crm_communications enable row level security;
alter table public.crm_products enable row level security;
alter table public.crm_email_signatures enable row level security;
alter table public.crm_audit_log enable row level security;

-- Public community reads include only approved plans and venues.
drop policy if exists "Anyone can read plans" on public.plans;
drop policy if exists "Anyone can read approved plans" on public.plans;
create policy "Anyone can read approved plans" on public.plans for select to anon, authenticated using (moderation_status = 'approved');
drop policy if exists "Members can submit plans" on public.plans;
drop policy if exists "Supporters can submit plans" on public.plans;
create policy "Supporters can submit plans" on public.plans for insert to authenticated with check (
  host_id = (select auth.uid())
  and moderation_status = 'pending'
  and exists (
    select 1 from public.supporter_memberships m
    where m.user_id = (select auth.uid())
      and m.status in ('active', 'trialing')
      and m.current_period_end > now()
  )
);

drop policy if exists "Anyone can read safe spaces" on public.safe_spaces;
drop policy if exists "Anyone can read approved safe spaces" on public.safe_spaces;
create policy "Anyone can read approved safe spaces" on public.safe_spaces for select to anon, authenticated using (moderation_status = 'approved');
drop policy if exists "Members can suggest safe spaces" on public.safe_spaces;
create policy "Members can suggest safe spaces" on public.safe_spaces for insert to authenticated with check (submitted_by = (select auth.uid()) and moderation_status = 'pending');
drop policy if exists "Members can vouch for safe spaces" on public.safe_spaces;
drop policy if exists "Members can update approved venue vouches" on public.safe_spaces;
drop policy if exists "Members can read venue vouches" on public.safe_space_vouches;
create policy "Members can read their venue vouches" on public.safe_space_vouches for select to authenticated using (user_id = (select auth.uid()));
create policy "Members can vouch for approved venues" on public.safe_space_vouches for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.safe_spaces s where s.id = safe_space_id and s.moderation_status = 'approved'));

drop policy if exists "Members can read attendee list" on public.plan_attendees;
create policy "Members can read own attendance" on public.plan_attendees for select to authenticated using (user_id = (select auth.uid()));
create policy "Members can join approved plans" on public.plan_attendees for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.plans p where p.id = plan_id and p.moderation_status = 'approved'));
create policy "Members can leave their plans" on public.plan_attendees for delete to authenticated using (user_id = (select auth.uid()));

create or replace view public.plan_attendee_counts as
  select plan_id, count(*)::integer as attendee_count from public.plan_attendees group by plan_id;
create or replace view public.safe_space_vouch_counts as
  select safe_space_id, count(*)::integer as vouch_count from public.safe_space_vouches group by safe_space_id;

drop policy if exists "Anyone can read messages" on public.messages;
create policy "Community messages are readable" on public.messages for select to authenticated using (room_type = 'cohort');
create policy "Members can send community messages" on public.messages for insert to authenticated with check (room_type = 'cohort' and sender_id = (select auth.uid()));

-- CRM records intentionally have no anon/authenticated policies or table grants.
revoke all on public.crm_staff, public.crm_tasks, public.crm_contacts, public.crm_tickets,
  public.crm_communications, public.crm_products, public.crm_email_signatures, public.crm_audit_log
  from anon, authenticated;
grant all on public.crm_staff, public.crm_tasks, public.crm_contacts, public.crm_tickets,
  public.crm_communications, public.crm_products, public.crm_email_signatures, public.crm_audit_log
  to service_role;

grant select, insert, update on public.plans, public.safe_spaces to anon, authenticated;
grant select, insert, delete on public.plan_attendees to authenticated;
grant select, insert on public.safe_space_vouches to authenticated;
grant select, insert on public.messages to authenticated;
grant select on public.plan_attendee_counts, public.safe_space_vouch_counts to anon, authenticated;
grant usage, select on all sequences in schema public to service_role;
