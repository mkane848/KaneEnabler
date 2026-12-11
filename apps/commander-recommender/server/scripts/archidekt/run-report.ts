/**
 * Writes baseline/archidekt/REPORT.md from the committed deck snapshots and
 * the seeded card database. Makes no network calls.
 *
 *   pnpm --filter mtg-recommender-server run prepare-data     (once, if unseeded)
 *   pnpm --filter mtg-recommender-server run report:baseline
 *
 * Deterministic on purpose: no timestamps, decks sorted by name. Re-run it
 * after a scoring or signal change and the REPORT.md diff *is* the review of
 * how that change moved the owner's own decks.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  findCardsByOracleIds,
  findFunctionsByOracleIds,
  findSignalsByOracleIds,
  isSeeded,
} from '../../src/db';
import { analyzeDeck } from '../../src/services/deckAnalysis';
import { LOOP_ARCHETYPES } from '../../src/services/lifecycle';
import { loadCommanderPool, rankCommanders } from '../../src/services/rankCommanders';
import { applySingletonLimits } from '../../src/services/singleton';
import type { OwnedCard } from '../../src/services/synergy';
import type { CardRow } from '../../src/types';
import type { DeckSnapshot } from './normalize';
import { CATEGORY_MAP_PATH, DECKS_DIR, REPORT_PATH } from './paths';
import {
  commanderRank,
  compareCategories,
  describeLoop,
  lookupLabel,
  recallSummary,
  tagStatus,
  unclaimedThemes,
  type CategoryComparison,
  type CategoryMap,
  type ReportCard,
  type TagStatus,
} from './report';

interface DeckReport {
  snapshot: DeckSnapshot;
  unresolved: string[];
  rank: number | null;
  selectedCount: number;
  weakMatchesOnly: boolean;
  tags: { tag: string; status: TagStatus }[];
  categories: CategoryComparison[];
  unclaimed: string[];
  loops: string[];
  assembledLoops: number;
}

function loadSnapshots(): DeckSnapshot[] {
  return fs
    .readdirSync(DECKS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(DECKS_DIR, f), 'utf-8')) as DeckSnapshot)
    .sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id - b.id);
}

function buildDeckReport(
  snapshot: DeckSnapshot,
  map: CategoryMap,
  pool: ReturnType<typeof loadCommanderPool>,
): DeckReport {
  const inDeck = snapshot.cards.filter((c) => c.inDeck);
  const rows = new Map<string, CardRow>(
    findCardsByOracleIds([...new Set(inDeck.map((c) => c.oracleId))]).map((r) => [r.oracle_id, r]),
  );
  const unresolved = inDeck.filter((c) => !rows.has(c.oracleId)).map((c) => c.name);
  const toOwned = (cards: typeof inDeck): OwnedCard[] =>
    cards.flatMap((c) => {
      const row = rows.get(c.oracleId);
      return row ? [{ row, quantity: c.quantity }] : [];
    });

  const commanderIds = new Set(snapshot.commanders.map((c) => c.oracleId));
  // Recall: the 99 alone, exactly as a user would paste a deck to ask "who
  // should lead this?". The commander staying in would hand it to itself.
  const { owned: theNinetyNine } = applySingletonLimits(
    toOwned(inDeck.filter((c) => !commanderIds.has(c.oracleId))),
  );
  const ranking = rankCommanders(theNinetyNine, pool);

  // Themes and roles: the whole deck, commander included — the corpus
  // convention, and what the owner's categories describe.
  const { owned: wholeDeck } = applySingletonLimits(toOwned(inDeck));
  const signalsByCard = findSignalsByOracleIds(wholeDeck.map((e) => e.row.oracle_id));
  const themes = analyzeDeck(wholeDeck, signalsByCard).themes;
  const loops = themes.filter((t) => LOOP_ARCHETYPES.has(t.archetype));

  const reportCards: ReportCard[] = inDeck
    .filter((c) => rows.has(c.oracleId))
    .map((c) => ({ name: c.name, oracleId: c.oracleId, categories: c.categories }));
  const ownLabels = [...snapshot.deckTags, ...new Set(inDeck.flatMap((c) => c.categories))];

  return {
    snapshot,
    unresolved,
    rank: commanderRank(ranking.scored, [...commanderIds]),
    selectedCount: ranking.selected.length,
    weakMatchesOnly: ranking.weakMatchesOnly,
    tags: snapshot.deckTags.map((tag) => ({ tag, status: tagStatus(map, tag, themes) })),
    categories: compareCategories(
      reportCards,
      signalsByCard,
      map,
      findFunctionsByOracleIds(reportCards.map((c) => c.oracleId)),
    ),
    // Loops get their own line below; listing them here too would only
    // repeat it.
    unclaimed: unclaimedThemes(
      map,
      ownLabels,
      themes.filter((t) => !LOOP_ARCHETYPES.has(t.archetype)),
    ),
    loops: loops.map(describeLoop),
    assembledLoops: loops.filter((t) => t.complete).length,
  };
}

const pct = (n: number, d: number) => (d === 0 ? '—' : `${Math.round((n / d) * 100)}%`);
const list = (names: string[]) => (names.length ? names.join(', ') : '—');
const cell = (s: string) => s.replace(/\|/g, '\\|');

// A broader label's keys cover only part of what the owner means by it, so
// its percentage is coverage and its "owner only" cards are uncovered rather
// than missed — see CategoryMap.broader.
const labelCell = (category: string, broader: boolean) =>
  broader ? `${category} (broader)` : category;
const BROADER_NOTE =
  '_(broader)_: the label means more than its engine keys (card draw is a subset of card ' +
  'advantage), so its percentage is how much the engine covers, and its owner-only cards are ' +
  'outside the engine’s keys rather than misses.';

const TAG_MARK: Record<TagStatus, string> = {
  detected: 'detected',
  missed: '**missed**',
  noCounterpart: 'no engine counterpart',
  unmapped: 'unmapped',
  ignored: 'ignored',
};

function render(reports: DeckReport[], map: CategoryMap): string {
  const out: string[] = [];
  const recall = recallSummary(reports.map((r) => r.rank));

  out.push('# Archidekt baseline report', '');
  out.push(
    'Generated by `pnpm --filter mtg-recommender-server run report:baseline` from the snapshots in',
    '`decks/` and the seeded card database. Do not edit by hand — see `README.md`.',
    '',
  );

  out.push('## Commander recall', '');
  out.push(
    "Each deck's 99 (commander removed) run through the recommender's own ranking; the rank is where",
    'the commander the owner actually built around lands among every scored unit.',
    '',
  );
  out.push('| Measure | Decks |', '| --- | --- |');
  for (const { k, hits } of recall.atK) {
    out.push(`| Rank ≤ ${k} | ${hits} / ${recall.decks} (${pct(hits, recall.decks)}) |`);
  }
  out.push(`| Median rank | ${recall.median ?? 'unranked'} |`, '');

  out.push(
    '| Deck | Commander | Rank | Suggestions shown | Loops assembled |',
    '| --- | --- | --- | --- | --- |',
  );
  for (const r of reports) {
    const shown = `${r.selectedCount}${r.weakMatchesOnly ? ' (weak matches only)' : ''}`;
    out.push(
      `| [${cell(r.snapshot.name)}](${r.snapshot.url}) | ${cell(r.snapshot.commanders.map((c) => c.name).join(' + '))} | ${r.rank ?? 'not scored'} | ${shown} | ${r.assembledLoops} |`,
    );
  }
  out.push('');

  // Owner vocabulary the map doesn't cover yet — the input for the next
  // round of mapping (or of engine work, for "no engine counterpart").
  const unmapped = new Map<string, number>();
  const noCounterpart = new Map<string, number>();
  for (const r of reports) {
    const labels = new Set([
      ...r.snapshot.deckTags,
      ...r.snapshot.cards.filter((c) => c.inDeck).flatMap((c) => c.categories),
    ]);
    for (const label of labels) {
      const m = lookupLabel(map, label);
      const bucket =
        m.kind === 'unmapped' ? unmapped : m.kind === 'noCounterpart' ? noCounterpart : null;
      bucket?.set(label, (bucket.get(label) ?? 0) + 1);
    }
  }
  const counted = (m: Map<string, number>) =>
    [...m.entries()]
      .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'en'))
      .map(([label, n]) => `${label} (${n})`)
      .join(', ') || '—';
  out.push('## Owner vocabulary', '');
  out.push(`- **No engine counterpart** (decks using it): ${counted(noCounterpart)}`);
  out.push(`- **Unmapped** — add to \`category-map.json\`: ${counted(unmapped)}`, '');

  // Aggregate agreement per category across every deck.
  const totals = new Map<
    string,
    { keys: string[]; broader: boolean; tagged: number; agreed: number; engineOnly: number }
  >();
  for (const r of reports) {
    for (const c of r.categories) {
      const t = totals.get(c.category) ?? {
        keys: c.keys,
        broader: c.broader,
        tagged: 0,
        agreed: 0,
        engineOnly: 0,
      };
      t.tagged += c.tagged;
      t.agreed += c.agreed.length;
      t.engineOnly += c.engineOnly.length;
      totals.set(c.category, t);
    }
  }
  out.push('## Category agreement, all decks', '');
  out.push(
    '| Category | Engine keys | Owner-tagged | Engine agrees | Engine-only |',
    '| --- | --- | --- | --- | --- |',
  );
  for (const [category, t] of [...totals.entries()].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
    out.push(
      `| ${cell(labelCell(category, t.broader))} | ${cell(t.keys.join(', '))} | ${t.tagged} | ${t.agreed} (${pct(t.agreed, t.tagged)}) | ${t.engineOnly} |`,
    );
  }
  out.push('', BROADER_NOTE, '');

  out.push('## Per deck', '');
  for (const r of reports) {
    out.push(`### [${r.snapshot.name}](${r.snapshot.url})`, '');
    out.push(`- **Commander:** ${r.snapshot.commanders.map((c) => c.name).join(' + ')}`);
    out.push(`- **Commander rank:** ${r.rank ?? 'not scored'}`);
    if (r.tags.length) {
      out.push(
        `- **Deck tags:** ${r.tags.map((t) => `${t.tag} (${TAG_MARK[t.status]})`).join(', ')}`,
      );
    } else {
      out.push('- **Deck tags:** none on Archidekt');
    }
    out.push(`- **Engine themes no tag or category claims:** ${list(r.unclaimed)}`);
    out.push(`- **Loops:** ${list(r.loops)}`);
    if (r.unresolved.length) out.push(`- **Not in cards.sqlite:** ${list(r.unresolved)}`);
    out.push('');
    if (r.categories.length) {
      out.push('| Category | Agrees | Owner only | Engine only |', '| --- | --- | --- | --- |');
      for (const c of r.categories) {
        out.push(
          `| ${cell(labelCell(c.category, c.broader))} | ${c.agreed.length}/${c.tagged} | ${cell(list(c.ownerOnly))} | ${cell(list(c.engineOnly))} |`,
        );
      }
      out.push('');
    }
  }

  return out.join('\n');
}

function main() {
  if (!isSeeded) {
    throw new Error('cards.sqlite is not seeded — run `pnpm run prepare-data` first.');
  }
  const map = JSON.parse(fs.readFileSync(CATEGORY_MAP_PATH, 'utf-8')) as CategoryMap;
  const pool = loadCommanderPool();
  const reports = loadSnapshots().map((s) => buildDeckReport(s, map, pool));
  fs.writeFileSync(REPORT_PATH, render(reports, map));
  const recall = recallSummary(reports.map((r) => r.rank));
  console.log(
    `Wrote ${path.relative(process.cwd(), REPORT_PATH)} — ${reports.length} decks, ` +
      recall.atK.map(({ k, hits }) => `≤${k}: ${hits}`).join(', ') +
      `, median rank ${recall.median ?? 'unranked'}.`,
  );
}

main();
