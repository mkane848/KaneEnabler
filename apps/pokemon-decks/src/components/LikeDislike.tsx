import {
  useAuth,
  usePtcgCardPreferences,
  useRemovePtcgCardPreference,
  useSetPtcgCardPreference,
  type Sentiment,
} from '@mtg/profile';

/** The signed-in player's liked and disliked card names (empty when signed out). */
export function useCardSentiments(): ReadonlyMap<string, Sentiment> {
  const { user } = useAuth();
  const { data } = usePtcgCardPreferences(user?.id ?? null);
  return new Map((data ?? []).map((p) => [p.cardName, p.sentiment]));
}

/**
 * Like/dislike a card by name — every print of it, since the game treats them
 * as one card. Renders nothing signed out, as in the Commander Recommender:
 * marking cards isn't what this tool is for, so it doesn't prompt sign-in.
 * Disliking a deck's attacker hides that deck from the collection results.
 */
export function LikeDislike({ cardName }: { cardName: string }) {
  const { user } = useAuth();
  const sentiments = useCardSentiments();
  const setPreference = useSetPtcgCardPreference();
  const removePreference = useRemovePtcgCardPreference();
  if (!user) return null;

  const current = sentiments.get(cardName) ?? null;
  const toggle = (sentiment: Sentiment) => {
    if (current === sentiment) removePreference.mutate({ userId: user.id, cardName });
    else setPreference.mutate({ userId: user.id, input: { cardName, sentiment } });
  };

  return (
    <div className="like-dislike" role="group" aria-label={`Your take on ${cardName}`}>
      <button
        type="button"
        className={['like-dislike-btn', current === 'like' && 'is-liked'].filter(Boolean).join(' ')}
        aria-pressed={current === 'like'}
        aria-label={current === 'like' ? `Remove like from ${cardName}` : `Like ${cardName}`}
        onClick={() => toggle('like')}
      >
        ♥
      </button>
      <button
        type="button"
        className={['like-dislike-btn', current === 'dislike' && 'is-disliked']
          .filter(Boolean)
          .join(' ')}
        aria-pressed={current === 'dislike'}
        aria-label={
          current === 'dislike' ? `Remove dislike from ${cardName}` : `Dislike ${cardName}`
        }
        onClick={() => toggle('dislike')}
      >
        ✕
      </button>
    </div>
  );
}
