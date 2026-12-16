drop policy if exists "Members can submit plans" on public.plans;
drop policy if exists "Supporters can submit plans" on public.plans;
drop policy if exists "Members can submit free buddy requests or supporter plans" on public.plans;
create policy "Members can submit free buddy requests or supporter plans"
  on public.plans for insert to authenticated
  with check (
    host_id = (select auth.uid())
    and moderation_status = 'pending'
    and (
      (plan_type = 'walk_in_buddy' and ticket_price_pence is null)
      or exists (
        select 1 from public.supporter_memberships m
        where m.user_id = (select auth.uid())
          and m.status in ('active', 'trialing')
          and m.current_period_end > now()
      )
    )
  );
