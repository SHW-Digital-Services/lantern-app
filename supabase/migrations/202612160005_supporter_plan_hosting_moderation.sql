drop policy if exists "Anyone can read plans" on public.plans;
drop policy if exists "Anyone can read approved plans" on public.plans;
create policy "Anyone can read approved plans"
  on public.plans for select to anon, authenticated
  using (moderation_status = 'approved');

drop policy if exists "Members can submit plans" on public.plans;
drop policy if exists "Supporters can submit plans" on public.plans;
create policy "Supporters can submit plans"
  on public.plans for insert to authenticated
  with check (
    host_id = (select auth.uid())
    and moderation_status = 'pending'
    and exists (
      select 1 from public.supporter_memberships m
      where m.user_id = (select auth.uid())
        and m.status in ('active', 'trialing')
        and m.current_period_end > now()
    )
  );
