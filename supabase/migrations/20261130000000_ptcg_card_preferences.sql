-- Pokémon TCG card likes/dislikes (issue #100), the Pokémon counterpart of
-- card_preferences. Owner-approved 2026-11-30.
--
-- Keyed by card name, not a print id: TCGdex ids (sv10-003) are per print,
-- and the game treats every print sharing a name as the same card — the deck
-- builder already counts ownership by name (apps/pokemon-decks/src/engine/
-- collection.ts). Magic's table keys on Scryfall's oracle_id for the same
-- reason; Pokémon has no such id.
--
-- Same columns and owner-only RLS as card_preferences (checked against the
-- live table 2026-11-30), so @mtg/profile's hooks for the two stay parallel.
-- Deliberately tighter than that table: policies are for `authenticated`
-- only, use the (select auth.uid()) form Supabase recommends so it's
-- evaluated once per query, and anon gets no grants (signed-out pages never
-- query it). No separate user_id index: the unique (user_id, card_name)
-- index leads with user_id.

create table public.ptcg_card_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_name text not null check (char_length(card_name) between 1 and 200),
  sentiment text not null check (sentiment in ('like', 'dislike')),
  tags text[] not null default '{}',
  note text,
  created_at timestamptz not null default now(),
  -- One row per card: you can't both like and dislike it.
  unique (user_id, card_name)
);

alter table public.ptcg_card_preferences enable row level security;

create policy "Owners read their Pokémon card preferences"
  on public.ptcg_card_preferences for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Owners add their Pokémon card preferences"
  on public.ptcg_card_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Owners change their Pokémon card preferences"
  on public.ptcg_card_preferences for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Owners remove their Pokémon card preferences"
  on public.ptcg_card_preferences for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.ptcg_card_preferences from anon;
grant select, insert, update, delete on public.ptcg_card_preferences to authenticated;
