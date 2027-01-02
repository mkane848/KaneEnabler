import * as HoverCard from '@radix-ui/react-hover-card';
import { CardArt } from './CardArt';
import { printLink } from '../lib/printLink';
import {
  useEffect,
  useCallback,
  memo,
  useMemo,
  createContext,
  useContext,
  useState,
  type ReactNode,
} from 'react';
import { Modal, ModalClose, ModalTitle } from '@mtg/ui';
import { FORMAT_LABELS, type Format, type PtcgCard } from '@ptcg/rules';
import type { Catalog } from '../data/catalog';

interface Selection {
  id: string;
  opener: HTMLButtonElement;
  recommendation?: string;
}

interface Inspector {
  catalog: Catalog;
  active: boolean;
  inspect: (selection: Selection) => void;
}
const Context = createContext<Inspector | null>(null);

function label(card: PtcgCard, catalog: Catalog) {
  return [catalog.sets.get(card.setId)?.code ?? card.setId, card.localId].join(' ');
}

export const CardReference = memo(function CardReference({
  card,
  details = false,
  compact = false,
  recommendation,
}: {
  card: PtcgCard;
  details?: boolean;
  compact?: boolean;
  recommendation?: string;
}) {
  const inspector = useContext(Context);
  if (!inspector) return card.name;
  const { catalog, inspect } = inspector;
  const set = catalog.sets.get(card.setId);
  return (
    <HoverCard.Root openDelay={150} closeDelay={100}>
      <HoverCard.Trigger asChild>
        <button
          type="button"
          className="print-link"
          aria-haspopup="dialog"
          aria-label={[details ? 'Details for' : '', card.name, set?.name, label(card, catalog)]
            .filter(Boolean)
            .join(' ')}
          onClick={(event) => inspect({ id: card.id, opener: event.currentTarget, recommendation })}
        >
          {details ? 'Details' : card.name}
          {!compact && <small> {label(card, catalog)}</small>}
        </button>
      </HoverCard.Trigger>
      {!inspector.active && (
        <HoverCard.Portal>
          <HoverCard.Content
            side="right"
            sideOffset={8}
            collisionPadding={12}
            className="mtg-card mtg-card-pad-sm print-preview"
            aria-hidden
          >
            <CardArt card={card} decorative />
            <strong>{card.name}</strong>
            <div>
              {set?.name} · {label(card, catalog)}
            </div>
            {card.hp && (
              <div>
                {card.hp} HP · {card.types?.join('/')}
              </div>
            )}
            <div>{card.attacks?.map((a) => a.name).join(' · ') ?? card.effect}</div>
          </HoverCard.Content>
        </HoverCard.Portal>
      )}
    </HoverCard.Root>
  );
});

export function CardInspector({
  catalog,
  format,
  children,
}: {
  catalog: Catalog | null;
  format: Format;
  children: ReactNode;
}) {
  const [selection, inspect] = useState<Selection | null>(null);
  const card = selection && catalog?.byId.get(selection.id);
  const close = useCallback(() => inspect(null), []);
  const opener = selection?.opener;
  // A preference update can remove the selected deck while the modal
  // is open. The shared Modal normally restores focus to the trigger.
  useEffect(() => {
    if (!opener) return;
    const root = opener.closest('main') ?? document.body;
    const observer = new MutationObserver(() => {
      if (!opener.isConnected) close();
    });
    observer.observe(root, { subtree: true, childList: true });
    return () => {
      observer.disconnect();
      if (!opener.isConnected)
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) {
            document.querySelector<HTMLElement>('.results-summary, main .deck-title')?.focus();
            if (document.activeElement === document.body)
              document.querySelector<HTMLElement>('main h1')?.focus();
          }
        });
    };
  }, [opener, close]);
  const active = !!card;
  const value = useMemo(() => catalog && { catalog, active, inspect }, [catalog, active]);
  return (
    <Context.Provider value={value}>
      {children}
      {catalog && card && (
        <CardDetails
          card={card}
          catalog={catalog}
          format={format}
          recommendation={selection?.recommendation}
          close={close}
        />
      )}
    </Context.Provider>
  );
}

function CardDetails({
  card: recommended,
  catalog,
  format,
  recommendation,
  close,
}: {
  card: PtcgCard;
  catalog: Catalog;
  format: Format;
  recommendation?: string;
  close: () => void;
}) {
  const [id, select] = useState(recommended.id);
  const card = catalog.byId.get(id) ?? recommended;
  const href = printLink(card, catalog);
  const set = catalog.sets.get(card.setId);
  const { source } = catalog.index;
  const prints = catalog.byName.get(card.name) ?? [];
  return (
    <Modal onClose={close}>
      <div className="about-head">
        <ModalTitle>{card.name}</ModalTitle>
        <ModalClose className="mtg-btn mtg-btn-ghost">Done</ModalClose>
      </div>
      {recommendation && (
        <p>
          <strong>Recommended · {label(recommended, catalog)}</strong> · {recommendation}
        </p>
      )}
      {card.image && (
        <a
          key={card.id}
          className="print-image"
          href={card.image + '/low.webp'}
          target="_blank"
          rel="noreferrer"
        >
          <CardArt card={card} decorative />
          Open card image
        </a>
      )}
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
      {card.weaknesses?.map((w) => (
        <p key={'weak' + w.type}>
          Weakness: {w.type} {w.value}
        </p>
      ))}
      {card.resistances?.map((r) => (
        <p key={'resist' + r.type}>
          Resistance: {r.type} {r.value}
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
      {href && (
        <p>
          <a href={href} target="_blank" rel="noreferrer">
            View {label(card, catalog)} on Limitless
          </a>
        </p>
      )}
      <p>
        <a
          href={'https://github.com/tcgdex/cards-database/tree/' + source.commit}
          target="_blank"
          rel="noreferrer"
        >
          TCGdex source · {source.committedAt.slice(0, 10)}
        </a>
      </p>
    </Modal>
  );
}
