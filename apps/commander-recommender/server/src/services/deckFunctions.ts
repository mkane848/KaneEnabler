/**
 * How many cards in the submitted list do each job — ramp, removal, a board
 * wipe — grouped the way the owner's own deck template groups them.
 *
 * Counts only, deliberately: no "you need 10 ramp" target yet (owner
 * decision, 2026-12-03). The Archidekt baseline report is where targets
 * would be derived from, once the matchers have earned that trust.
 */
import { FUNCTION_GROUPS, FUNCTIONS, type FunctionGroup, type FunctionKey } from './cardFunctions';
import { toSupportingCard, type OwnedCard, type SupportingCard } from './synergy';

export interface DeckFunction {
  key: FunctionKey;
  label: string;
  cards: SupportingCard[];
}

export interface DeckFunctionGroup {
  group: FunctionGroup;
  label: string;
  /** Distinct cards in the group — a card that both draws and digs counts once. */
  count: number;
  /** Only the functions at least one card performs, in vocabulary order. */
  functions: DeckFunction[];
}

/** Every group, empty ones included: "0 board wipes" is itself the finding. */
export function summarizeFunctions(
  owned: OwnedCard[],
  functionsByCard: Map<string, FunctionKey[]>,
): DeckFunctionGroup[] {
  const byName = (a: SupportingCard, b: SupportingCard) => a.name.localeCompare(b.name);
  return FUNCTION_GROUPS.map(({ key: group, label }) => {
    const functions: DeckFunction[] = [];
    const distinct = new Set<string>();
    for (const def of FUNCTIONS) {
      if (def.group !== group) continue;
      const entries = owned.filter((entry) =>
        functionsByCard.get(entry.row.oracle_id)?.includes(def.key),
      );
      if (entries.length === 0) continue;
      for (const entry of entries) distinct.add(entry.row.oracle_id);
      functions.push({
        key: def.key,
        label: def.label,
        cards: entries.map(toSupportingCard).sort(byName),
      });
    }
    return { group, label, count: distinct.size, functions };
  });
}
