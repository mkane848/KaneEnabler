import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { supabase } from './client';
import { PROFILE_WRITE_META } from './ProfileErrorToast';
import { fromPtcgCardRow, type PtcgCardPreferenceRow } from './rows';
import type { PtcgCardPreference, PtcgCardPreferenceInput } from './types';

/**
 * Pokémon TCG card likes/dislikes (ptcg_card_preferences) — the Pokémon
 * counterpart of useCardPreferences, keyed by card name rather than oracle_id.
 * Only the single-card writers exist: nothing likes several Pokémon cards as
 * one unit the way a Magic Partner pair is.
 */

const TABLE = 'ptcg_card_preferences';
const QUERY_KEY = 'ptcg-card-preferences';
const NOT_CONFIGURED = 'Profiles are not configured for this deployment.';

const cacheKey = (userId: string): [string, string] => [QUERY_KEY, userId];

interface OptimisticContext {
  previous: PtcgCardPreference[] | undefined;
}

/** All of the signed-in user's Pokémon card preferences. RLS scopes the select to their own rows. */
export function usePtcgCardPreferences(
  userId: string | null,
): UseQueryResult<PtcgCardPreference[]> {
  return useQuery({
    queryKey: [QUERY_KEY, userId],
    queryFn: async () => {
      // `enabled` below guarantees TanStack Query never invokes queryFn while
      // supabase is null.
      const { data, error } = await supabase!.from(TABLE).select('*');
      if (error) throw new Error(error.message);
      return (data as PtcgCardPreferenceRow[]).map(fromPtcgCardRow);
    },
    enabled: supabase != null && userId != null,
  });
}

/**
 * Optimistic, like the Magic hooks (docs/state-machine-audit.md D7): patched
 * in onMutate, rolled back in onError, reconciled by a refetch in onSettled,
 * so a quick second tap sees the new state instead of re-sending the old one.
 */
function useOptimisticMutation<Vars extends { userId: string }>(
  write: (vars: Vars) => Promise<void>,
  patch: (current: PtcgCardPreference[] | undefined, vars: Vars) => PtcgCardPreference[],
) {
  const queryClient = useQueryClient();
  return useMutation<void, Error, Vars, OptimisticContext>({
    meta: PROFILE_WRITE_META,
    mutationFn: write,
    onMutate: async (vars) => {
      const key = cacheKey(vars.userId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PtcgCardPreference[]>(key);
      queryClient.setQueryData<PtcgCardPreference[]>(key, (current) => patch(current, vars));
      return { previous };
    },
    onError: (_error, { userId }, context) => {
      queryClient.setQueryData(cacheKey(userId), context?.previous);
    },
    onSettled: (_data, _error, { userId }) => {
      void queryClient.invalidateQueries({ queryKey: cacheKey(userId) });
    },
  });
}

/** Sets (upserts) a like/dislike on one card name. */
export function useSetPtcgCardPreference() {
  return useOptimisticMutation<{ userId: string; input: PtcgCardPreferenceInput }>(
    async ({ userId, input }) => {
      if (!supabase) throw new Error(NOT_CONFIGURED);
      const { error } = await supabase.from(TABLE).upsert(
        {
          user_id: userId,
          card_name: input.cardName,
          sentiment: input.sentiment,
          tags: input.tags ?? [],
          note: input.note ?? null,
        },
        { onConflict: 'user_id,card_name' },
      );
      if (error) throw new Error(error.message);
    },
    (current, { userId, input }) => {
      const existing = current?.find((p) => p.cardName === input.cardName);
      const next: PtcgCardPreference = {
        id: existing?.id ?? `optimistic:${input.cardName}`,
        userId,
        cardName: input.cardName,
        sentiment: input.sentiment,
        tags: input.tags ?? existing?.tags ?? [],
        note: input.note ?? existing?.note ?? null,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      return [...(current ?? []).filter((p) => p.cardName !== input.cardName), next];
    },
  );
}

/** Clears a card's preference — the only way back to neutral. */
export function useRemovePtcgCardPreference() {
  return useOptimisticMutation<{ userId: string; cardName: string }>(
    async ({ userId, cardName }) => {
      if (!supabase) throw new Error(NOT_CONFIGURED);
      const { error } = await supabase
        .from(TABLE)
        .delete()
        .eq('user_id', userId)
        .eq('card_name', cardName);
      if (error) throw new Error(error.message);
    },
    (current, { cardName }) => (current ?? []).filter((p) => p.cardName !== cardName),
  );
}
