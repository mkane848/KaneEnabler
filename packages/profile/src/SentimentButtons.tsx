import type { Sentiment } from './types';

export interface SentimentButtonsProps {
  /** What is currently recorded, or null for neither. */
  value: Sentiment | null;
  /** Called with the button pressed; the caller decides whether that adds, switches or removes. */
  onToggle: (sentiment: Sentiment) => void;
  /** Accessible names, spelled out per call site: a commander, a Pokémon and a combo each read differently. */
  labels: { like: string; unlike: string; dislike: string; undislike: string };
  /** Names the pair for assistive tech, e.g. "Your take on Pikachu". */
  groupLabel?: string;
  className?: string;
}

/**
 * The heart and cross pair shown beside a card or combo. Presentational only:
 * each app wires it to its own preference hooks, since what a toggle writes
 * (oracle ids, a card name, a combo snapshot) differs. Geometry and the
 * default tones live in theme.css as `.mtg-icon-btn` / `.mtg-sentiment-btn`.
 */
export function SentimentButtons({
  value,
  onToggle,
  labels,
  groupLabel,
  className,
}: SentimentButtonsProps) {
  return (
    <span
      className={['mtg-sentiment', className].filter(Boolean).join(' ')}
      role="group"
      aria-label={groupLabel}
    >
      <button
        type="button"
        className={`mtg-icon-btn mtg-sentiment-btn${value === 'like' ? ' is-liked' : ''}`}
        aria-pressed={value === 'like'}
        aria-label={value === 'like' ? labels.unlike : labels.like}
        onClick={() => onToggle('like')}
      >
        ♥
      </button>
      <button
        type="button"
        className={`mtg-icon-btn mtg-sentiment-btn${value === 'dislike' ? ' is-disliked' : ''}`}
        aria-pressed={value === 'dislike'}
        aria-label={value === 'dislike' ? labels.undislike : labels.dislike}
        onClick={() => onToggle('dislike')}
      >
        ✕
      </button>
    </span>
  );
}
