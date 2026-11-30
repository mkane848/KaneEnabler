/**
 * The platform's tools, listed once. The nav bar and the landing page both
 * read this, so a tool's name, link and game can't drift between them the way
 * four hand-copied link lists had.
 *
 * Hrefs are root-relative platform subpaths: production serves every tool from
 * one origin (scripts/build-platform.mjs), which is what lets the shared
 * sign-in carry across them.
 */
export type GameId = 'mtg' | 'ptcg';

export interface PlatformGame {
  id: GameId;
  /** Full name, for headings. */
  label: string;
  /** Short name, for the nav. */
  navLabel: string;
}

export const GAMES: readonly PlatformGame[] = [
  { id: 'mtg', label: 'Magic: The Gathering', navLabel: 'Magic' },
  { id: 'ptcg', label: 'Pokémon TCG', navLabel: 'Pokémon' },
];

export type ToolId = 'recommender' | 'time-counters' | 'pokemon-decks';

export interface PlatformTool {
  id: ToolId;
  game: GameId;
  /** The tool's name everywhere: nav, landing card, browser tab. */
  name: string;
  href: string;
  /** One line, shown under the name in the nav menu. */
  summary: string;
  /** A short paragraph, for the landing page. */
  description: string;
}

export const TOOLS: readonly PlatformTool[] = [
  {
    id: 'recommender',
    game: 'mtg',
    name: 'Commander Recommender',
    href: '/recommender/',
    summary: 'Ranked Commanders for your card list',
    description:
      'Paste or upload a decklist and get ranked Commander suggestions — including Partner and Background pairs — with cited synergies, ban-list legality, and an estimated Bracket.',
  },
  {
    id: 'time-counters',
    game: 'mtg',
    name: 'Time Counters',
    href: '/time-counters/',
    summary: 'Turn tracker for one Doctor Who deck',
    description:
      "A turn tracker built for one Jeskai deck's Suspend, Vanishing, Fading, and Saga cards — plus The Tenth Doctor and Rose Tyler's own time-counter abilities.",
  },
  {
    id: 'pokemon-decks',
    game: 'ptcg',
    name: 'Pokémon Deck Builder',
    href: '/pokemon/',
    summary: 'Decks from your Pokémon collection',
    description:
      'Paste your Pokémon TCG collection and get decks you can build from it — or build around one Pokémon — for Standard, Expanded, Gym Leader Challenge or Unlimited.',
  },
];

export const PLATFORM_NAME = 'KaneEnabler';
export const HOME_HREF = '/';
/** The profile page lives in apps/home. */
export const PROFILE_HREF = '/profile';

export function toolsForGame(game: GameId): PlatformTool[] {
  return TOOLS.filter((tool) => tool.game === game);
}
