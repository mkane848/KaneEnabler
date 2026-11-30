-- Bring card_preferences and combo_preferences' RLS in line with
-- ptcg_card_preferences (20261130000000). Owner-approved 2026-11-30.
--
-- Supabase's performance advisor flagged all eight policies as
-- auth_rls_initplan: a bare auth.uid() is re-evaluated per row, while
-- (select auth.uid()) is planned once as an initPlan and reused. The
-- predicate is otherwise unchanged — owner-only, exactly as before.
--
-- Scoping the policies to authenticated and revoking anon's grants is
-- defence in depth, not a behaviour change: @mtg/profile only queries these
-- tables with a signed-in user id (`enabled: userId != null`, and every
-- mutation takes the session's userId), and anon already matched no rows
-- because auth.uid() is null for it. Nothing else in the database (views,
-- functions) references either table.

-- card_preferences

drop policy card_preferences_select_own on public.card_preferences;
drop policy card_preferences_insert_own on public.card_preferences;
drop policy card_preferences_update_own on public.card_preferences;
drop policy card_preferences_delete_own on public.card_preferences;

create policy card_preferences_select_own
  on public.card_preferences for select to authenticated
  using ((select auth.uid()) = user_id);

create policy card_preferences_insert_own
  on public.card_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy card_preferences_update_own
  on public.card_preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy card_preferences_delete_own
  on public.card_preferences for delete to authenticated
  using ((select auth.uid()) = user_id);

-- combo_preferences

drop policy combo_preferences_select_own on public.combo_preferences;
drop policy combo_preferences_insert_own on public.combo_preferences;
drop policy combo_preferences_update_own on public.combo_preferences;
drop policy combo_preferences_delete_own on public.combo_preferences;

create policy combo_preferences_select_own
  on public.combo_preferences for select to authenticated
  using ((select auth.uid()) = user_id);

create policy combo_preferences_insert_own
  on public.combo_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy combo_preferences_update_own
  on public.combo_preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy combo_preferences_delete_own
  on public.combo_preferences for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Grants: anon had every table privilege (Supabase's default for new public
-- tables). authenticated keeps its existing grants untouched.

revoke all on public.card_preferences from anon;
revoke all on public.combo_preferences from anon;
