import { Modal, ModalClose, ModalTitle } from '@mtg/ui';

const SOURCE_URL = 'https://github.com/mkane848/KaneEnabler/tree/main/apps/pokemon-decks';
const CHANGELOG_URL =
  'https://github.com/mkane848/KaneEnabler/blob/main/apps/pokemon-decks/CHANGELOG.md';

export function AboutDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose}>
      <div className="about-head">
        <ModalTitle asChild>
          <h2 className="mtg-heading about-title">Pokémon Deck Builder</h2>
        </ModalTitle>
        <ModalClose asChild>
          <button type="button" className="mtg-btn mtg-btn-ghost mtg-btn-sm">
            Done
          </button>
        </ModalClose>
      </div>
      <p className="about-version">Version {__APP_VERSION__}</p>
      <p>
        Paste your Pokémon TCG collection to see the decks you can build toward, or build a 60-card
        list around one Pokémon — for Standard, Expanded, Gym Leader Challenge or Unlimited.
      </p>
      <p>
        Decks are a heuristic starting point built from card text and deck-construction rules, not a
        tested or meta-aware list.
      </p>
      <p>
        Signing in is optional and only saves the Pokémon you like or dislike; a disliked Pokémon's
        decks are hidden from your results. It stores your email and those card names — your
        collection stays in this browser — and nothing you mark is shown to anyone but you.
      </p>
      {import.meta.env.HAS_TOURNAMENTS && (
        <p>Tournament data from Limitless. Comparisons do not affect rankings.</p>
      )}
      <dl className="about-facts">
        <div>
          <dt>Card data and images</dt>
          <dd>
            <a href="https://tcgdex.dev" target="_blank" rel="noreferrer noopener">
              TCGdex
            </a>
          </dd>
        </div>
        <div>
          <dt>Gym Leader Challenge rules</dt>
          <dd>
            <a href="https://gymleaderchallenge.com" target="_blank" rel="noreferrer noopener">
              gymleaderchallenge.com
            </a>
          </dd>
        </div>
        <div>
          <dt>Source</dt>
          <dd>
            <a href={SOURCE_URL} target="_blank" rel="noreferrer noopener">
              GitHub
            </a>{' '}
            ·{' '}
            <a href={CHANGELOG_URL} target="_blank" rel="noreferrer noopener">
              Changelog
            </a>
          </dd>
        </div>
      </dl>
    </Modal>
  );
}
