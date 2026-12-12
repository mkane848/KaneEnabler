import {
  SentimentButtons,
  comboKey,
  useAuth,
  useComboPreferencesIndex,
  useRemoveComboPreference,
  useSetComboPreference,
} from '@mtg/profile';
import type { Sentiment } from '@mtg/profile';
import type { ComboDTO } from '../types';

/**
 * Stores a snapshot of the combo as shown (cards/produces/description/
 * permalink), never re-fetched from Commander Spellbook just to render a
 * favourites list later — docs/handoff.md's Phase 7 and api-policy.md both
 * require that. Hidden entirely when signed out, matching
 * LikeDislikeButtons.
 */
export function ComboFavoriteButton({ combo }: { combo: ComboDTO }) {
  const { user } = useAuth();
  const key = comboKey(combo.cards);
  const comboIndex = useComboPreferencesIndex();
  const setPreference = useSetComboPreference();
  const removePreference = useRemoveComboPreference();

  if (!user) return null;

  const current = comboIndex.get(key)?.sentiment ?? null;

  function toggle(sentiment: Sentiment) {
    if (!user) return;
    if (current === sentiment) {
      removePreference.mutate({ userId: user.id, comboKey: key });
      return;
    }
    setPreference.mutate({
      userId: user.id,
      input: {
        comboKey: key,
        sentiment,
        spellbookId: combo.id ?? undefined,
        snapshot: combo,
      },
    });
  }

  return (
    <SentimentButtons
      className="combo-favorite-row"
      value={current}
      onToggle={toggle}
      groupLabel="Your take on this combo"
      labels={{
        like: 'Favourite this combo',
        unlike: 'Remove from favourites',
        dislike: 'Mark as a combo you hate',
        undislike: 'Remove from hated combos',
      }}
    />
  );
}
