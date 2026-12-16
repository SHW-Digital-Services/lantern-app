alter table public.supporter_memberships
  add column if not exists cancel_at_period_end boolean not null default false;

create table if not exists public.crm_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  source text not null check (source in ('one_time', 'supporter_subscription')),
  product_id uuid references public.crm_products(id) on delete set null,
  stripe_checkout_session_id text unique,
  stripe_invoice_id text unique,
  stripe_payment_intent_id text unique,
  stripe_subscription_id text,
  stripe_customer_id text,
  stripe_price_id text,
  amount_total integer not null check (amount_total >= 0),
  currency text not null default 'gbp' check (currency = 'gbp'),
  description text not null default '',
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'expired', 'refund_pending', 'partially_refunded', 'refunded')),
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (stripe_checkout_session_id is not null or stripe_invoice_id is not null)
);

create index if not exists crm_payments_user_created_idx on public.crm_payments(user_id, created_at desc);
create index if not exists crm_payments_status_created_idx on public.crm_payments(status, created_at desc);

alter table public.crm_payments enable row level security;
revoke all on public.crm_payments from anon, authenticated;
grant all on public.crm_payments to service_role;
