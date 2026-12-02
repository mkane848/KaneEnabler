/**
 * Turns Archidekt's deck JSON into the committed snapshot shape, and decides
 * which decks a refresh actually needs to fetch.
 *
 * The snapshot keeps names and ids only. Oracle text is never stored here —
 * the report reads it from our own cards.sqlite by oracle id (root AGENTS.md
 * hard rule 4), so Archidekt's `text`/`oTags`/prices are dropped on purpose.
 * Output is deterministic (sorted, no fetch timestamp) so a refresh where
 * nothing changed upstream produces no diff and the workflow opens no PR.
 */
import type { ListedDeck } from './client';

export interface SnapshotCategory {
  name: string;
  includedInDeck: boolean;
  isPremier: boolean;
}

export interface SnapshotCard {
  name: string;
  oracleId: string;
  scryfallId: string | null;
  quantity: number;
  categories: string[];
  /** False for Maybeboard/Sideboard-style categories Archidekt excludes from the deck. */
  inDeck: boolean;
}

export interface DeckSnapshot {
  id: number;
  name: string;
  url: string;
  updatedAt: string;
  edhBracket: number | null;
  deckTags: string[];
  categories: SnapshotCategory[];
  commanders: { name: string; oracleId: string }[];
  cards: SnapshotCard[];
}

// Only the fields we read. Everything is optional because this is someone
// else's undocumented API — a missing field should degrade, not crash.
interface RawCategory {
  name?: string;
  includedInDeck?: boolean;
  isPremier?: boolean;
}

interface RawCardEntry {
  quantity?: number;
  categories?: string[] | null;
  deletedAt?: string | null;
  card?: {
    uid?: string;
    oracleCard?: { name?: string; uid?: string };
  };
}

interface RawTag {
  name?: string;
  position?: string;
}

interface RawDeck {
  id?: number;
  name?: string;
  updatedAt?: string;
  edhBracket?: number | null;
  deckTags?: (RawTag | string)[];
  categories?: RawCategory[];
  cards?: RawCardEntry[];
}

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'en');

function tagName(tag: RawTag | string): string | null {
  if (typeof tag === 'string') return tag.trim() || null;
  return tag.name?.trim() || null;
}

export function normalizeDeck(raw: unknown): DeckSnapshot {
  const deck = (raw ?? {}) as RawDeck;
  if (typeof deck.id !== 'number' || !deck.name || !deck.updatedAt) {
    throw new Error('Archidekt deck response is missing id, name or updatedAt.');
  }

  const categories: SnapshotCategory[] = (deck.categories ?? [])
    .filter((c): c is RawCategory & { name: string } => !!c.name)
    .map((c) => ({
      name: c.name,
      // Archidekt's own default for a category is "counts toward the deck".
      includedInDeck: c.includedInDeck !== false,
      isPremier: c.isPremier === true,
    }))
    .sort(byName);
  const included = new Map(categories.map((c) => [c.name, c.includedInDeck]));

  // The owner's tag order is meaningful (it's how they rank the deck's
  // axes), so keep Archidekt's `position` order rather than sorting by name.
  const deckTags = [...(deck.deckTags ?? [])]
    .sort((a, b) =>
      typeof a === 'string' || typeof b === 'string'
        ? 0
        : (a.position ?? '').localeCompare(b.position ?? ''),
    )
    .map(tagName)
    .filter((t): t is string => !!t);

  const cards: SnapshotCard[] = [];
  for (const entry of deck.cards ?? []) {
    const oracle = entry.card?.oracleCard;
    if (entry.deletedAt || !oracle?.name || !oracle.uid) continue;
    const quantity = entry.quantity ?? 1;
    if (quantity <= 0) continue;
    const cardCategories = [...(entry.categories ?? [])].sort((a, b) => a.localeCompare(b, 'en'));
    cards.push({
      name: oracle.name,
      oracleId: oracle.uid,
      scryfallId: entry.card?.uid ?? null,
      quantity,
      categories: cardCategories,
      // One excluded category is enough to keep a card out: "Maybeboard" plus
      // "Ramp" is still a maybe. Unknown categories count as included, the
      // same default as above. The importer checks the resulting total
      // against the listing's own `size` and warns on a mismatch.
      inDeck: cardCategories.every((c) => included.get(c) !== false),
    });
  }
  cards.sort((a, b) => byName(a, b) || a.oracleId.localeCompare(b.oracleId));

  // The category literally named "Commander" is Archidekt's convention; a
  // premier category is the fallback for a deck that renamed it.
  const isCommanderCategory = (name: string) => name.toLowerCase() === 'commander';
  const commanderCategory = categories.some((c) => isCommanderCategory(c.name))
    ? isCommanderCategory
    : (name: string) => categories.some((c) => c.isPremier && c.name === name);
  const commanders = cards
    .filter((c) => c.inDeck && c.categories.some(commanderCategory))
    .map((c) => ({ name: c.name, oracleId: c.oracleId }));

  return {
    id: deck.id,
    name: deck.name,
    url: `https://archidekt.com/decks/${deck.id}`,
    updatedAt: deck.updatedAt,
    edhBracket: typeof deck.edhBracket === 'number' ? deck.edhBracket : null,
    deckTags,
    categories,
    commanders,
    cards,
  };
}

/** Total in-deck copies — what Archidekt's listing reports as `size`. */
export function inDeckSize(snapshot: DeckSnapshot): number {
  return snapshot.cards.reduce((sum, c) => sum + (c.inDeck ? c.quantity : 0), 0);
}

export interface FetchPlan {
  /** Commander decks we may import: public or unlisted, owned by this user. */
  eligible: ListedDeck[];
  /** Private decks, skipped and reported by name. */
  skippedPrivate: ListedDeck[];
  /** Eligible decks whose snapshot is missing or older than the listing. */
  toFetch: ListedDeck[];
  /** Snapshot ids no longer in the eligible listing (deleted, made private, re-formatted). */
  stale: number[];
}

export function planFetch(
  listing: ListedDeck[],
  username: string,
  existing: Map<number, string>,
  force = false,
): FetchPlan {
  const owner = username.toLowerCase();
  const mine = listing.filter(
    (d) =>
      d.deckFormat === 3 &&
      // The listing is already owner-filtered; this guards against the
      // filter ever being ignored and importing strangers' decks.
      (d.owner?.username === undefined || d.owner.username.toLowerCase() === owner),
  );
  const skippedPrivate = mine.filter((d) => d.private);
  const eligible = mine.filter((d) => !d.private);
  const eligibleIds = new Set(eligible.map((d) => d.id));

  return {
    eligible,
    skippedPrivate,
    toFetch: eligible.filter((d) => force || existing.get(d.id) !== d.updatedAt),
    stale: [...existing.keys()].filter((id) => !eligibleIds.has(id)).sort((a, b) => a - b),
  };
}

/** Stable on-disk form: two-space JSON with a trailing newline. */
export function serializeSnapshot(snapshot: DeckSnapshot): string {
  return JSON.stringify(snapshot, null, 2) + '\n';
}
