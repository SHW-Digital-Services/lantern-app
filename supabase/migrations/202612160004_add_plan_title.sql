alter table public.plans
  add column if not exists title text not null default 'Community plan';
