import { PrintComparison } from './PrintComparison';
import { TournamentInsights } from './TournamentInsights';
import { useMemo } from 'react';
import { DECK_SIZE, type Format } from '@ptcg/rules';
import type { Verify } from '../engine/verify';
import { CardList } from '../components/CardList';
import { CardReference } from './CardReference';
import { useState } from 'react';
import type { BuiltDeck, DeckLine } from '../engine/build';
import { ROLE_LABELS } from '../engine/roles';
import type { RankedDeck } from '../engine/recommend';
import type { Catalog } from '../data/catalog';
import { exportList } from '../lib/exportList';
import { CardArt } from './CardArt';
import { LikeDislike } from './LikeDislike';

const SLOT_LABELS: Record<DeckLine['slot'], string> = {
  line: 'Main line',
  support: 'Support Pokémon',
  partner: 'Partner attackers',
  energy: 'Energy',
  ...ROLE_LABELS,
};

const pct = (n: number) => `${Math.round(n * 100)}%`;

function CopyButton({ text }: { text: () => string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <button
      type="button"
      className="mtg-btn mtg-btn-sm mtg-btn-ghost"
      onClick={() => {
        navigator.clipboard.writeText(text()).then(
          () => setState('copied'),
          () => setState('failed'),
        );
      }}
    >
      {state === 'copied' ? 'Copied' : state === 'failed' ? "Couldn't copy" : 'Copy list'}
    </button>
  );
}

export function DeckView({
  deck,
  catalog,
  verify,
  format,
}: {
  deck: BuiltDeck | RankedDeck;
  catalog: Catalog;
  verify?: Verify;
  format: Format;
}) {
  const bySlot = new Map<DeckLine['slot'], DeckLine[]>();
  for (const line of deck.cards) bySlot.set(line.slot, [...(bySlot.get(line.slot) ?? []), line]);
  const recommendation = (cardId: string) => {
    const row = deck.cards.find((l) => l.card.id === cardId);
    return row && row.count + '× ' + SLOT_LABELS[row.slot];
  };
  const breakdown = 'breakdown' in deck ? deck.breakdown : null;
  const rows = useMemo(() => verify?.(deck.cards) ?? [], [verify, deck]);
  const byLine = new Map(rows.map((r) => [r.line, r]));
  const confirmed = rows.reduce((n, r) => n + r.confirmed, 0);
  const review = rows.reduce((n, r) => n + r.review, 0);
  const missingTotal = rows.reduce((n, r) => n + r.missing, 0);
  return (
    <article className="mtg-card mtg-card-raised mtg-card-pad-sm deck-card">
      <header className="deck-head">
        <CardArt card={deck.attacker} className="deck-art" decorative />
        <div className="deck-head-text">
          <h3 tabIndex={-1} className="mtg-heading deck-title">
            <CardReference
              compact
              card={deck.attacker}
              recommendation={recommendation(deck.attacker.id)}
            />
          </h3>
          <p className="deck-sub">
            {deck.line.map((c, i) => (
              <span key={c.id}>
                {i > 0 && ' → '}
                <CardReference card={c} recommendation={recommendation(c.id)} />
              </span>
            ))}
            {deck.energyTypes.map((t) => (
              <span key={t} className="mtg-badge type-badge">
                {t}
              </span>
            ))}
          </p>
        </div>
        <div className="deck-actions">
          <LikeDislike cardName={deck.attacker.name} />
          <CopyButton text={() => exportList(deck.cards, catalog)} />
        </div>
      </header>

      {verify && (
        <p className="deck-owned">
          <strong>{confirmed} confirmed</strong> · {review} to check · {missingTotal} missing
          {confirmed === DECK_SIZE &&
            !review &&
            !missingTotal &&
            !deck.violations.length &&
            ' — ready to play.'}
        </p>
      )}
      {breakdown && <small>Ranking estimates ownership by card name and basic Energy type.</small>}
      {breakdown && (
        <dl className="deck-breakdown" aria-label="Why this deck ranks here">
          <div>
            <dt>Cards owned</dt>
            <dd>{pct(breakdown.owned)}</dd>
          </div>
          <div>
            <dt>Line owned</dt>
            <dd>{pct(breakdown.line)}</dd>
          </div>
          <div>
            <dt>Trainers owned</dt>
            <dd>{pct(breakdown.trainers)}</dd>
          </div>
          <div>
            <dt>Attack strength</dt>
            <dd>{pct(breakdown.strength)}</dd>
          </div>
        </dl>
      )}

      {deck.violations.length > 0 && (
        <ul className="deck-violations">
          {deck.violations.map((v) => (
            <li key={v.code}>{v.message}</li>
          ))}
        </ul>
      )}

      <CardList title={`Full list`}>
        {() =>
          [...bySlot].map(([slot, lines]) => (
            <section key={slot}>
              <h4 className="mtg-eyebrow">{SLOT_LABELS[slot]}</h4>
              <ul>
                {lines.map((l) => (
                  <li key={l.card.id}>
                    <span className="count">{l.count}×</span>{' '}
                    <CardReference card={l.card} recommendation={recommendation(l.card.id)} />
                    {verify && <span> — {byLine.get(l)?.confirmed} confirmed</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))
        }
      </CardList>

      {!!review && (
        <CardList title={`Check printing (${review})`}>
          {() => (
            <ul>
              {rows
                .filter((r) => r.review)
                .map((r) => (
                  <li key={r.line.card.id}>
                    {r.review}×{' '}
                    <CardReference
                      card={r.line.card}
                      recommendation={recommendation(r.line.card.id)}
                    />{' '}
                    — verify set and number
                  </li>
                ))}
            </ul>
          )}
        </CardList>
      )}
      {!!missingTotal && (
        <CardList title={`Cards to find (${missingTotal})`}>
          {() => (
            <ul>
              {rows
                .filter((r) => r.missing)
                .map((r) => (
                  <li key={r.line.card.id}>
                    {r.missing}×{' '}
                    <CardReference
                      card={r.line.card}
                      recommendation={recommendation(r.line.card.id)}
                    />
                  </li>
                ))}
            </ul>
          )}
        </CardList>
      )}
      {rows.some((r) => r.comparisons.size) && (
        <CardList title="Compare other copies">
          {() => (
            <ul>
              {rows.flatMap((r) =>
                [...r.comparisons].map((c) => (
                  <li key={r.line.card.id + c.id}>
                    <PrintComparison
                      card={r.line.card}
                      imported={c}
                      recommendation={recommendation(r.line.card.id)}
                      legal={catalog.legality.isLegal(c, format)}
                    />
                  </li>
                )),
              )}
            </ul>
          )}
        </CardList>
      )}
      {format === 'standard' && import.meta.env.HAS_TOURNAMENTS && (
        <CardList title="Tournament insights">
          {() => <TournamentInsights key={deck.attacker.id} deck={deck} />}
        </CardList>
      )}
    </article>
  );
}
