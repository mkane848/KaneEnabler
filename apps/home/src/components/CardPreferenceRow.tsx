import { useState } from 'react';
import { useSetCardPreference, useRemoveCardPreference } from '@mtg/profile';
import type { CardPreference } from '@mtg/profile';
import type { ResolvedCard } from '../api/cards';

interface Props {
  userId: string;
  preference: CardPreference;
  /** Undefined while the batch lookup is still loading, or if the oracle_id no longer resolves. */
  card: ResolvedCard | undefined;
  /** True while the batch lookup is in flight: the name shows as loading, not as an id. */
  resolving?: boolean;
}

/**
 * One row in the profile's liked/disliked cards list — the "browse page"
 * docs/handoff.md's Phase 7 scoped out of v1 and deferred, now a consumer
 * of the same useCardPreferences/useSetCardPreference hooks the
 * recommender's own like/dislike/jank UI already uses. Jank toggling
 * preserves the row's other tags, matching CardDetailDialog's JankToggle;
 * the note field is new here — the schema always had it, but no UI ever
 * exposed it for editing before this page.
 */
export function CardPreferenceRow({ userId, preference, card, resolving = false }: Props) {
  const setPreference = useSetCardPreference();
  const removePreference = useRemoveCardPreference();
  // Show the stored note until the user edits, then keep their draft so a
  // background refetch can't clobber in-progress typing. Once the stored
  // value catches up with the draft, drop it — a later external change is
  // then reflected instead of being masked by a stale draft.
  const [draft, setDraft] = useState<string | null>(null);
  const storedNote = preference.note ?? '';
  const note = draft ?? storedNote;
  const isJank = preference.tags.includes('jank');

  if (draft !== null && storedNote === draft) setDraft(null);

  function toggleJank() {
    const tags = isJank
      ? preference.tags.filter((tag) => tag !== 'jank')
      : [...preference.tags, 'jank'];
    setPreference.mutate({
      userId,
      input: {
        oracleId: preference.oracleId,
        sentiment: preference.sentiment,
        tags,
        note: preference.note ?? undefined,
      },
    });
  }

  function saveNote() {
    if (draft === null || draft === storedNote) return;
    setPreference.mutate({
      userId,
      input: {
        oracleId: preference.oracleId,
        sentiment: preference.sentiment,
        tags: preference.tags,
        note: draft === '' ? null : draft,
      },
    });
  }

  return (
    <li className="profile-card-row">
      {/* The slot is always there, image or not, so the text beside it doesn't
          move over when the image arrives with the card's details. */}
      <div className="profile-card-thumb">
        {card?.imageUri && <img src={card.imageUri} alt="" />}
      </div>
      <div className="profile-card-body">
        {/* One line, whatever the name: "Loading card…" and the name it turns
            into take the same height, so the rows under it don't move when card
            details arrive. A name too long for the line ends in "…" and shows
            whole on hover. */}
        <div className="profile-card-heading">
          {card || !resolving ? (
            <span className="profile-card-name" title={card?.name ?? preference.oracleId}>
              {card?.name ?? preference.oracleId}
            </span>
          ) : (
            <span className="profile-card-name profile-card-name-pending">Loading card…</span>
          )}
        </div>

        {preference.sentiment === 'like' && (
          <button
            type="button"
            className="mtg-pill profile-jank-toggle"
            aria-pressed={isJank}
            onClick={toggleJank}
          >
            {isJank ? '★ Favourite jank card' : 'Mark as favourite jank card'}
          </button>
        )}

        {/* Stays bespoke, not a `Field`: a per-row inline note whose `aria-label`
            names it by card — a visible label on every row would be noise. */}
        <textarea
          className="mtg-input profile-note-input"
          placeholder="Add a note…"
          aria-label={`Note for ${card?.name ?? preference.oracleId}`}
          value={note}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={saveNote}
        />

        {/* The Commander badge sits beside Remove, not beside the name: there it
            neither takes the name's room nor makes the row taller when it appears. */}
        <div className="profile-card-footer">
          <button
            type="button"
            className="mtg-btn mtg-btn-danger mtg-btn-sm profile-remove"
            onClick={() => removePreference.mutate({ userId, oracleId: preference.oracleId })}
          >
            Remove
          </button>
          {card?.isCommanderEligible && (
            <span className="mtg-badge mtg-badge-outline">Commander</span>
          )}
        </div>
      </div>
    </li>
  );
}
