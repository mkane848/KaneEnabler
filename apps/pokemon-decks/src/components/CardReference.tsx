import { createContext, useContext, useState, type ReactNode } from 'react';
import { Modal, ModalClose, ModalTitle } from '@mtg/ui';
import { FORMAT_LABELS, type Format, type PtcgCard } from '@ptcg/rules';
import type { Catalog } from '../data/catalog';

interface Inspector {
  catalog: Catalog;
  inspect: (id: string) => void;
}
const Context = createContext<Inspector | null>(null);

function label(card: PtcgCard, catalog: Catalog) {
  return [catalog.sets.get(card.setId)?.code ?? card.setId, card.localId].join(' ');
}

export function CardReference({
  card,
  details = false,
  compact = false,
}: {
  card: PtcgCard;
  details?: boolean;
  compact?: boolean;
}) {
  const inspector = useContext(Context);
  if (!inspector) return card.name;
  const { catalog, inspect } = inspector;
  const set = catalog.sets.get(card.setId);
  return (
    <button
      type="button"
      className="print-link"
      aria-haspopup="dialog"
      aria-label={[details ? 'Details for' : '', card.name, set?.name, label(card, catalog)]
        .filter(Boolean)
        .join(' ')}
      onClick={() => inspect(card.id)}
    >
      {details ? 'Details' : card.name} {!compact && <small>{label(card, catalog)}</small>}
    </button>
  );
}

export function CardInspector({
  catalog,
  format,
  children,
}: {
  catalog: Catalog | null;
  format: Format;
  children: ReactNode;
}) {
  const [id, select] = useState<string | null>(null);
  const card = id && catalog?.byId.get(id);
  return (
    <Context.Provider value={catalog && { catalog, inspect: select }}>
      {children}
      {catalog && card && (
        <CardDetails card={card} catalog={catalog} format={format} select={select} />
      )}
    </Context.Provider>
  );
}

function CardDetails({
  card,
  catalog,
  format,
  select,
}: {
  card: PtcgCard;
  catalog: Catalog;
  format: Format;
  select: (id: string | null) => void;
}) {
  const set = catalog.sets.get(card.setId);
  const prints = catalog.byName.get(card.name) ?? [];
  return (
    <Modal onClose={() => select(null)}>
      <div className="about-head">
        <ModalTitle>{card.name}</ModalTitle>
        <ModalClose className="mtg-btn mtg-btn-ghost">Done</ModalClose>
      </div>
      <p>
        {[set?.name, label(card, catalog), card.rarity, set?.releaseDate]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p>
        {[
          card.category,
          card.stage,
          card.trainerType,
          card.energyType,
          card.types?.join('/'),
          card.hp != null && card.hp + ' HP',
          card.evolveFrom && 'Evolves from ' + card.evolveFrom,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {card.effect && <p>{card.effect}</p>}
      {card.abilities?.map((a, i) => (
        <p key={i}>
          <strong>
            {a.type} · {a.name}
          </strong>{' '}
          {a.effect}
        </p>
      ))}
      {card.attacks?.map((a, i) => (
        <p key={i}>
          <strong>
            {a.name} {a.damage}
          </strong>{' '}
          ({a.cost.join(', ') || 'Free'}) {a.effect}
        </p>
      ))}
      {card.retreat != null && <p>Retreat cost: {card.retreat}</p>}
      <p>
        {FORMAT_LABELS[format]} ·{' '}
        {catalog.legality.isLegal(card, format) ? 'Legal print' : 'Outside card pool'}
        {card.regulationMark && ' · Mark ' + card.regulationMark}. Deck restrictions still apply.
      </p>
      {prints.length > 1 && (
        <label>
          Printings loaded for this format
          <select className="mtg-input" value={card.id} onChange={(e) => select(e.target.value)}>
            {prints.map((c) => (
              <option key={c.id} value={c.id}>
                {catalog.sets.get(c.setId)?.name} · {label(c, catalog)}
              </option>
            ))}
          </select>
        </label>
      )}
    </Modal>
  );
}
