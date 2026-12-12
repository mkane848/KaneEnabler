import { useRemoveComboPreference } from '@mtg/profile';
import type { ComboPreference } from '@mtg/profile';

/**
 * One row in the profile's favourite/hated combos list, rendered straight
 * from the stored snapshot — never a live Commander Spellbook call, per
 * docs/api-policy.md's regression guard (see ComboFavoriteButton.test.tsx).
 */
export function ComboPreferenceRow({
  userId,
  preference,
}: {
  userId: string;
  preference: ComboPreference;
}) {
  const removePreference = useRemoveComboPreference();
  const snapshot = preference.snapshot;
  const cards = snapshot.cards;
  const produces = snapshot.produces;
  // snapshot is jsonb with no server-side content validation (only RLS
  // ownership) — a user could write anything here via the Supabase client
  // directly, so the scheme is checked before ever using it as an href,
  // same defense-in-depth as not trusting any other externally-writable value.
  const permalink =
    typeof snapshot.permalink === 'string' && snapshot.permalink.startsWith('https://')
      ? snapshot.permalink
      : null;

  return (
    <li className="profile-combo-row">
      <div className="profile-combo-cards">
        {cards.length > 0 ? cards.join(' + ') : 'Unknown combo'}
      </div>
      {produces.length > 0 && <div className="profile-combo-produces">{produces.join(', ')}</div>}
      {snapshot.description && <p className="profile-combo-description">{snapshot.description}</p>}
      {permalink && (
        <a className="profile-combo-link" href={permalink} target="_blank" rel="noreferrer">
          View on Commander Spellbook →
        </a>
      )}
      <button
        type="button"
        className="mtg-btn mtg-btn-danger mtg-btn-sm profile-remove"
        onClick={() => removePreference.mutate({ userId, comboKey: preference.comboKey })}
      >
        Remove
      </button>
    </li>
  );
}
