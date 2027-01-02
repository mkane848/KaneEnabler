import { indexEvidence } from '../engine/verify';
import { CardList } from '../components/CardList';
import { CardReference, CardInspector } from '../components/CardReference';
import { useMemo, useState } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { Field } from '@mtg/ui';
import type { Format } from '@ptcg/rules';
import { DeckView } from '../components/DeckView';
import { FormatPicker } from '../components/FormatPicker';
import { useCardSentiments } from '../components/LikeDislike';
import { useCatalog } from '../data/useCatalog';
import { summarizeOwned } from '../engine/collection';
import { buildPool } from '../engine/pool';
import { recommendDecks } from '../engine/recommend';
import { loadCollectionText, saveCollectionText } from '../lib/collectionStorage';
import { parseList } from '../lib/parseList';
import { Status } from '@mtg/ui';

const route = getRouteApi('/');

export default function CollectionPage() {
  const { format } = route.useSearch();
  const navigate = route.useNavigate();
  const setFormat = (f: Format) => navigate({ search: { format: f } });
  const state = useCatalog(format);

  const [submitted, setSubmitted] = useState(loadCollectionText);
  const [showDisliked, setShowDisliked] = useState(false);
  const sentiments = useCardSentiments();

  // Keyed on the catalog, not `state`: useCatalog returns a new state object
  // every render, so typing in the box re-scored the whole collection on each
  // keystroke. The pool is built once per catalog and format, not per search.
  const catalog = state.status === 'ready' ? state.catalog : null;
  const pool = useMemo(() => (catalog ? buildPool(catalog, format) : null), [catalog, format]);
  const result = useMemo(() => {
    if (!catalog || !pool || !submitted.trim()) return null;
    const parsed = parseList(submitted, catalog);
    const owned = summarizeOwned(parsed.entries, pool.energyTypes);
    return {
      parsed,
      verify: indexEvidence(parsed.evidence, pool),
      decks: recommendDecks(pool, owned),
    };
  }, [catalog, pool, submitted]);

  // Hidden, not re-scored — the Commander Recommender's rule for dislikes
  // (docs/handoff.md, Phase 7): a preference filters and annotates only.
  const decks = result?.decks ?? [];
  const disliked = decks.filter((d) => sentiments.get(d.attacker.name) === 'dislike');
  const shown = showDisliked
    ? decks
    : decks.filter((d) => sentiments.get(d.attacker.name) !== 'dislike');

  return (
    <>
      <FormatPicker value={format} onChange={setFormat} />
      <form
        className="collection-form"
        onSubmit={(e) => {
          e.preventDefault();
          const draft = String(new FormData(e.currentTarget).get('cards') ?? '');
          saveCollectionText(draft);
          setSubmitted(draft);
        }}
      >
        <Field
          label="Your cards"
          hint="Paste a Pokémon TCG Live export (“4 Iono PAL 185”), or one card per line with an optional count. Remembered in this browser only."
        >
          {(control) => (
            <textarea
              {...control}
              className="mtg-input"
              rows={10}
              defaultValue={submitted}
              name="cards"
              placeholder={
                'Pokémon: 3\n2 Gastly POR 48\n1 Gengar ex TEF 104\n\nTrainer: 4\n4 Ultra Ball MEG 131'
              }
            />
          )}
        </Field>
        <button
          type="submit"
          className="mtg-btn mtg-btn-primary"
          disabled={state.status !== 'ready'}
        >
          Find decks
        </button>
      </form>

      {state.status === 'loading' && <Status kind="pending">Loading card data…</Status>}
      {state.status === 'error' && <Status kind="error">{state.error.message}</Status>}

      <CardInspector key={format} catalog={catalog} format={format}>
        {result && (
          <section className="results" aria-live="polite">
            <p className="results-summary" tabIndex={-1}>
              {result.parsed.total} cards read
              {result.parsed.unmatched.length > 0 &&
                `, ${result.parsed.unmatched.length} line${result.parsed.unmatched.length === 1 ? '' : 's'} not recognised`}
              . {result.decks.length} deck{result.decks.length === 1 ? '' : 's'} you can build
              toward.
              {disliked.length > 0 && (
                <>
                  {' '}
                  {disliked.length} with an attacker you disliked{' '}
                  <button
                    type="button"
                    className="mtg-btn mtg-btn-sm mtg-btn-ghost"
                    aria-pressed={showDisliked}
                    onClick={() => setShowDisliked((value) => !value)}
                  >
                    {showDisliked ? 'Hide' : 'Show'}
                  </button>
                </>
              )}
            </p>
            <CardList title={`Recognised cards`}>
              {() => (
                <>
                  <p>Only exact matches confirm a printing. Other rows show examples.</p>
                  <ul>
                    {result.parsed.evidence.map(
                      ({ card, count, line, resolution, alternatives }) => (
                        <li key={line}>
                          Line {line} ·{count}× <CardReference card={card} /> —{' '}
                          {
                            {
                              exact: 'Exact match',
                              nameOnly: 'Name only',
                              fallback: 'Check set and number',
                              ambiguous: 'Multiple sets',
                            }[resolution]
                          }
                          {alternatives?.map((c) => (
                            <span key={c.id}> · {catalog?.sets.get(c.setId)?.name ?? c.setId}</span>
                          ))}
                        </li>
                      ),
                    )}
                  </ul>
                </>
              )}
            </CardList>
            {result.parsed.unmatched.length > 0 && (
              <details className="unmatched">
                <summary>Lines not recognised</summary>
                <ul>
                  {result.parsed.unmatched.map((u, i) => (
                    <li key={i}>
                      <code>{u.line}</code> — {u.reason}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {result.decks.length === 0 && (
              <Status kind="empty">
                None of these cards start a deck in this format. Try another format, or build around
                a Pokémon instead.
              </Status>
            )}
            <div className="deck-grid">
              {shown.map((deck) =>
                state.status === 'ready' ? (
                  <DeckView
                    format={format}
                    key={deck.attacker.id}
                    deck={deck}
                    catalog={state.catalog}
                    verify={result.verify}
                  />
                ) : null,
              )}
            </div>
          </section>
        )}
      </CardInspector>
    </>
  );
}
