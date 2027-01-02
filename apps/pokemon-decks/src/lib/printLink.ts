import type { PtcgCard } from '@ptcg/rules';
import type { Catalog } from '../data/catalog';

// Checked against https://limitlesstcg.com/cards. Keep promos, subsets
// with their own numbering and new expansions out until verified.
const expansions = new Set(
  'SVI PAL OBF MEW PAR PAF TEF TWM SFA SCR SSP PRE JTG DRI BLK WHT MEG PFL ASC POR CRI PBL DLR'.split(
    ' ',
  ),
);

export function printLink(card: PtcgCard, catalog: Catalog) {
  const code = catalog.sets.get(card.setId)?.code;
  if (!code || !expansions.has(code) || catalog.setsByCode.get(code)?.length !== 1) return;
  if (!/^\d+$/.test(card.localId) || Number(card.localId) < 1) return;
  return 'https://limitlesstcg.com/cards/' + code + '/' + Number(card.localId);
}
