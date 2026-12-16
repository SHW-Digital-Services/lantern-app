alter table public.plans
  add column if not exists ticket_price_pence integer,
  add column if not exists host_cancelled_at timestamptz;

alter table public.plans
  drop constraint if exists plans_ticket_price_pence_check;

alter table public.plans
  add constraint plans_ticket_price_pence_check
  check (ticket_price_pence is null or ticket_price_pence between 30 and 1000000);

alter table public.crm_payments
  add column if not exists plan_id uuid references public.plans(id) on delete restrict;

create index if not exists crm_payments_plan_status_idx
  on public.crm_payments(plan_id, status)
  where plan_id is not null;

create unique index if not exists crm_payments_one_open_ticket_per_member_idx
  on public.crm_payments(plan_id, user_id)
  where plan_id is not null
    and status in ('pending', 'paid', 'refund_pending', 'partially_refunded');

create or replace function public.enforce_plan_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  capacity integer;
  attendee_total integer;
begin
  select max_spots into capacity
  from public.plans
  where id = new.plan_id
  for update;

  if not found then
    raise exception 'Plan not found.';
  end if;

  select count(*) into attendee_total
  from public.plan_attendees
  where plan_id = new.plan_id;

  if attendee_total + 1 >= capacity then
    raise exception 'This plan is full.';
  end if;

  return new;
end;
$$;

drop trigger if exists plan_attendees_capacity_check on public.plan_attendees;
create trigger plan_attendees_capacity_check
  before insert on public.plan_attendees
  for each row execute function public.enforce_plan_capacity();

revoke all on function public.enforce_plan_capacity() from public, anon, authenticated;

drop policy if exists "Anyone can read approved plans" on public.plans;
create policy "Anyone can read approved plans"
  on public.plans for select to anon, authenticated
  using (
    (moderation_status = 'approved' and host_cancelled_at is null)
    or host_id = (select auth.uid())
  );

drop policy if exists "Members can join approved plans" on public.plan_attendees;
drop policy if exists "Members can join free approved plans" on public.plan_attendees;
create policy "Members can join free approved plans"
  on public.plan_attendees for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.plans p
      where p.id = plan_id
        and p.moderation_status = 'approved'
        and p.host_cancelled_at is null
        and p.ticket_price_pence is null
    )
  );

drop policy if exists "Members can leave their plans" on public.plan_attendees;
drop policy if exists "Members can leave free plans" on public.plan_attendees;
create policy "Members can leave free plans"
  on public.plan_attendees for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.plans p
      where p.id = plan_id and p.ticket_price_pence is null
    )
  );

revoke update, delete on public.plans from anon, authenticated;
grant select, insert on public.plans to anon, authenticated;

create or replace function public.confirm_plan_ticket(p_payment_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  payment_row public.crm_payments%rowtype;
  plan_row public.plans%rowtype;
  attendee_total integer;
begin
  select * into payment_row
  from public.crm_payments
  where id = p_payment_id
    and source = 'one_time'
    and plan_id is not null
    and status = 'paid'
  for update;

  if not found then
    return false;
  end if;

  select * into plan_row
  from public.plans
  where id = payment_row.plan_id
  for update;

  if not found
    or plan_row.moderation_status <> 'approved'
    or plan_row.host_cancelled_at is not null
    or plan_row.ticket_price_pence is null
    or plan_row.ticket_price_pence <> payment_row.amount_total
    or payment_row.currency <> 'gbp'
    or payment_row.user_id is null
  then
    return false;
  end if;

  if exists (
    select 1 from public.plan_attendees
    where plan_id = plan_row.id and user_id = payment_row.user_id
  ) then
    return true;
  end if;

  select count(*) into attendee_total
  from public.plan_attendees
  where plan_id = plan_row.id;

  if attendee_total + 1 >= plan_row.max_spots then
    return false;
  end if;

  insert into public.plan_attendees (plan_id, user_id)
  values (plan_row.id, payment_row.user_id)
  on conflict (plan_id, user_id) do nothing;

  return true;
end;
$$;

revoke all on function public.confirm_plan_ticket(uuid) from public, anon, authenticated;
grant execute on function public.confirm_plan_ticket(uuid) to service_role;
