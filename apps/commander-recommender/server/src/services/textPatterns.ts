/**
 * Text helpers and trigger patterns read by both the archetype catalog
 * (`signals.ts`) and the loop catalog (`loops.ts`).
 *
 * A leaf on purpose: `signals.ts` builds its catalog from `loops.ts`, so if
 * the loops reached back into `signals.ts` for these at module load, which
 * file finished first would depend on which one something imported first.
 * Types still come from `signals.ts`; those imports vanish at runtime.
 */
import type { CardFacts, Vocabulary } from './signals';

export type Matcher = RegExp | ((f: CardFacts, vocab: Vocabulary) => boolean);

/** Splits text into clauses, so a qualifier is only picked up from the same
 * sentence as the payoff it restricts. */
export function clauses(text: string): string[] {
  return text.split(/[.;\n]/).filter((c) => c.trim().length > 0);
}

/** A matcher anchored to the start of one ability. Role matchers test a
 * card's whole text, where `^` would only ever see its first line. */
export function inClause(pattern: RegExp): Matcher {
  return (f) => clauses(f.text).some((clause) => pattern.test(clause));
}

/** A creature dying, as a trigger — aristocrats' death payoffs, and a Death
 * Loop's per-lap payoff. The two exclusions are explained at aristocrats'
 * rewards. Plain regexes on purpose: findQualifier reads their match text. */
export const DEATH_TRIGGERS: RegExp[] = [
  /(?:whenever|if)(?:(?!dealt damage by)[^.;])*(?<!would )\b(?:dies?|dying)\b/i,
  /(?:whenever|if)[^.;]*is put into (?:a|your) graveyard from the battlefield/i,
  /(?:whenever|if)[^.;]*is put into exile from the battlefield/i,
];
