/** @vitest-environment node */
import { expect, it } from 'vitest';
import { realCard, testCatalog } from '../test/catalog';
import { printLink } from './printLink';

const catalog = testCatalog('standard');
it.each([
  ['sv05-104', 'TEF/104'],
  ['sv05-193', 'TEF/193'],
  ['sv10-003', 'DRI/3'],
  ['me01-131', 'MEG/131'],
])('links %s to the corresponding print', (id, path) => {
  expect(printLink(realCard(catalog, id), catalog)).toBe('https://limitlesstcg.com/cards/' + path);
});
it('omits ambiguous, unverified and non-numeric references', () => {
  const card = realCard(catalog, 'sv10-003');
  expect(printLink({ ...card, localId: 'SV3' }, catalog)).toBeUndefined();
  expect(printLink({ ...card, setId: '30th' }, catalog)).toBeUndefined();
  const set = catalog.sets.get(card.setId)!;
  expect(
    printLink(card, { ...catalog, setsByCode: new Map([['DRI', [set, set]]]) }),
  ).toBeUndefined();
});
