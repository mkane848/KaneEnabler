import type { CommanderCardDTO } from '../types';

type ArtCard = Pick<CommanderCardDTO, 'name' | 'imageUri' | 'artCropUri' | 'artist'>;

/**
 * A card's art for a cropped banner, shown the way Scryfall's image rules
 * allow (https://scryfall.com/docs/api, "Use of Scryfall's images").
 *
 * Cropping the full card image cuts off its artist and copyright line, which
 * those rules forbid. So the banner uses Scryfall's art-only crop and credits
 * the artist and copyright beside it. A card with no art crop shows the whole
 * card, letterboxed, rather than a cropped one.
 */
export function CardArt({
  card,
  className,
  alt,
}: {
  card: ArtCard;
  className: string;
  alt: string;
}) {
  if (!card.artCropUri) {
    if (!card.imageUri) return null;
    return (
      <img className={`${className} is-whole-card`} src={card.imageUri} alt={alt} loading="lazy" />
    );
  }
  return (
    <>
      <img className={className} src={card.artCropUri} alt={alt} loading="lazy" />
      <span className="art-credit">
        {card.artist ? `Art by ${card.artist} · ` : ''}© Wizards of the Coast
      </span>
    </>
  );
}
