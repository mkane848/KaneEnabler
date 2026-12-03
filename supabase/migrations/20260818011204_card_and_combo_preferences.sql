-- Recovered 2026-12-03 from the live project's migration history
-- (supabase_migrations.schema_migrations, version 20260818011204): applied on
-- 2026-08-18 but never committed here. The SQL below is that stored statement verbatim.

-- Rule 903.4-adjacent product data, not a Magic rule itself: user preferences over
-- cards/commanders/combos. A commander is a card (cards.is_commander_eligible), so
-- favourite/disliked commanders reuse card_preferences rather than a second table
-- that could drift from it. See docs/handoff.md's Phase 7 for the full rationale.

create table public.card_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  oracle_id uuid not null,
  sentiment text not null check (sentiment in ('like', 'dislike')),
  tags text[] not null default '{}',
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, oracle_id)
);

comment on table public.card_preferences is
  'One row per user per card (keyed on Scryfall oracle_id, not printing id). Jank is a tag, not a separate list.';

create table public.combo_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  combo_key text not null,
  sentiment text not null check (sentiment in ('like', 'dislike')),
  spellbook_id text,
  snapshot jsonb not null,
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, combo_key)
);

comment on table public.combo_preferences is
  'combo_key is a hash of the sorted card names, not spellbook_id (nullable, unverified live contract). snapshot renders offline; refetched only on an explicit per-combo refresh click.';

alter table public.card_preferences enable row level security;
alter table public.combo_preferences enable row level security;

create policy "card_preferences_select_own" on public.card_preferences
  for select using (auth.uid() = user_id);
create policy "card_preferences_insert_own" on public.card_preferences
  for insert with check (auth.uid() = user_id);
create policy "card_preferences_update_own" on public.card_preferences
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "card_preferences_delete_own" on public.card_preferences
  for delete using (auth.uid() = user_id);

create policy "combo_preferences_select_own" on public.combo_preferences
  for select using (auth.uid() = user_id);
create policy "combo_preferences_insert_own" on public.combo_preferences
  for insert with check (auth.uid() = user_id);
create policy "combo_preferences_update_own" on public.combo_preferences
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "combo_preferences_delete_own" on public.combo_preferences
  for delete using (auth.uid() = user_id);

create index card_preferences_user_id_idx on public.card_preferences(user_id);
create index combo_preferences_user_id_idx on public.combo_preferences(user_id);
