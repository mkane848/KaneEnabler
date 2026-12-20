import { useState } from 'react';
import type { PtcgCard } from '@ptcg/rules';

/**
 * A card's picture, loaded by the visitor's browser straight from TCGdex's
 * image CDN — the same arrangement as the Magic tools and Scryfall's
 * (docs/api-policy.md). Lazy, so only cards actually on screen are
 * requested. When TCGdex has no image, or the request fails, an empty slot
 * of the same size stands in for it: every place this is used already says
 * the card's name, and the text beside it then lines up with its neighbours'
 * instead of moving over into the picture's place.
 */
export function CardArt({
  card,
  className,
  decorative = false,
}: {
  card: PtcgCard;
  className?: string;
  /** True where the card's name is already right beside the picture. */
  decorative?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!card.image || failed) {
    return <span className={`card-art-empty ${className ?? ''}`.trimEnd()} aria-hidden="true" />;
  }
  return (
    <img
      className={className}
      src={`${card.image}/low.webp`}
      alt={decorative ? '' : card.name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
