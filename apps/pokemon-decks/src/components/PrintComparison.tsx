import { Fragment } from 'react';
import type { PtcgCard } from '@ptcg/rules';
import { comparePrints, type PrintField } from '../engine/verify';
import { CardReference } from './CardReference';

const labels: Record<PrintField, string> = {
  category: 'Category',
  stage: 'Stage',
  suffix: 'Suffix',
  hp: 'HP',
  types: 'Types',
  evolveFrom: 'Evolves from',
  abilities: 'Abilities',
  attacks: 'Attacks',
  retreat: 'Retreat cost',
  weaknesses: 'Weakness',
  resistances: 'Resistance',
  effect: 'Rules text',
  trainerType: 'Trainer type',
  energyType: 'Energy type',
};

function describe(card: PtcgCard, field: PrintField) {
  if (card[field] == null) return 'Not listed';
  switch (field) {
    case 'abilities':
      return card.abilities?.map((a) => (
        <p key={a.name}>
          <strong>
            {a.type} · {a.name}
          </strong>{' '}
          {a.effect}
        </p>
      ));
    case 'attacks':
      return card.attacks?.map((a, i) => (
        <p key={i}>
          <strong>
            {a.name} {a.damage}
          </strong>{' '}
          ({a.cost.join(', ') || 'Free'}) {a.effect}
        </p>
      ));
    case 'types':
      return card.types?.join(', ');
    case 'weaknesses':
    case 'resistances':
      return card[field]?.map((m) => m.type + ' ' + m.value).join(', ') || 'None';
    default:
      return card[field];
  }
}

export function PrintComparison({
  card,
  imported,
  legal,
  recommendation,
}: {
  card: PtcgCard;
  imported: PtcgCard;
  legal: boolean;
  recommendation?: string;
}) {
  const { differences, status } = comparePrints(card, imported);
  return (
    <table className="print-comparison">
      <caption>
        {status === 'different'
          ? 'Gameplay differs. This copy cannot fill the missing slot.'
          : status === 'review'
            ? 'Incomplete card data. Check this printing before playing.'
            : 'Gameplay matches.'}
        {!legal && ' The imported print is outside this format’s card pool.'}
      </caption>
      <thead>
        <tr>
          <th scope="col">Recommended</th>
          <th scope="col">Imported</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <CardReference card={card} recommendation={recommendation} />
          </td>
          <td>
            <CardReference card={imported} />
          </td>
        </tr>
        {differences.map((field) => (
          <Fragment key={field}>
            <tr>
              <th colSpan={2}>{labels[field]}</th>
            </tr>
            <tr>
              <td>{describe(card, field)}</td>
              <td>{describe(imported, field)}</td>
            </tr>
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
