# Archidekt baseline

The repo owner's public Commander decks on Archidekt, imported with their own vocabulary: **deck
tags** (the deck's stated axes) and **card categories** (Ramp, Removal, Draw, …). This is the
standing baseline for refining the recommender. `REPORT.md` shows where the engine agrees with how
the owner actually builds, and where it doesn't.

## How this differs from the hand-traced corpus

`src/services/__fixtures__/decks/` holds twenty decks that were traced by hand against `signals.ts`,
each with a game plan the owner confirmed in conversation (see that folder's README). That corpus is
the evidence behind [`docs/archetypes.md`](../../../../../docs/archetypes.md), and its "confirmed
game plan" rule still governs it.

This folder is a second, broader tier. It covers every public Commander deck, and its labels are the
owner's own Archidekt tags and categories, written while building rather than reviewed against the
engine. Treat a tag as a strong hint about intent, not as a confirmed plan. Promote a deck to the
corpus only by the corpus's own process.

## Files

| File                | What                                                                           | Edited by               |
| ------------------- | ------------------------------------------------------------------------------ | ----------------------- |
| `config.json`       | Archidekt username to import                                                   | hand                    |
| `decks/<id>.json`   | One normalised snapshot per deck: names, oracle ids, quantities, categories    | `import:archidekt` only |
| `category-map.json` | Owner labels mapped to engine archetype keys (`cardDraw`, `kindred:Goblin`, …) | hand — owner-reviewed   |
| `REPORT.md`         | Commander recall + label-vs-engine agreement                                   | `report:baseline` only  |

Snapshots hold **no oracle text**. The report reads card text from our own `cards.sqlite` by oracle
id (root `AGENTS.md` hard rule 4).

## Refreshing

```bash
pnpm --filter mtg-recommender-server run import:archidekt     # pulls changed decks only
pnpm --filter mtg-recommender-server run prepare-data         # once, if cards.sqlite is unseeded
pnpm --filter mtg-recommender-server run report:baseline      # rewrites REPORT.md, no network
```

The **Archidekt refresh** GitHub workflow (`.github/workflows/archidekt-refresh.yml`, manual dispatch
only) runs the import and opens a PR when a deck changed. It does not regenerate `REPORT.md`, which
needs a seeded database. Regenerate that locally on the PR branch.

The import is incremental. It makes one listing request (about 60 decks per page), then one detail
request per deck whose `updatedAt` moved. Private decks are skipped and logged. A deck that is
deleted or made private has its snapshot removed. See
[`docs/api-policy.md`](../../../../../docs/api-policy.md)'s Archidekt section before changing what
the importer calls or when.

## Reading the report

- **Commander recall.** Each deck's 99 goes through the same `rankCommanders` that
  `POST /api/recommend` uses. The table shows where the owner's real commander lands. "not scored"
  means the commander never clears `scoreCommanders`' own bar for its own deck, which is the
  strongest signal of a gap.
- **Category agreement.** For each mapped category, the report shows how many of the owner's tagged
  cards the engine attributes to the same archetype in an active role (agreement), the tagged cards
  it misses ("owner only"), and the cards it attributes that no overlapping category claims
  ("engine only").
- **No engine counterpart.** Labels such as Ramp and Removal describe real deck roles the engine has
  no layer for yet. That list is the backlog.
- **Unclaimed themes.** These are engine themes that none of the deck's tags or categories mention.
  Each one is either a phantom theme or a real axis the owner never labelled.

When the report lists a label as **unmapped**, add it to `category-map.json` with an empty list if
the engine has no counterpart, or with archetype keys from `signals.ts` (bare or `archetype:qualifier`).
An entry starting `fn:` names a card _function_ rather than an archetype: `fn:removal` is one job,
and `fn:ramp` is any job in that group (see `src/services/cardFunctions.ts`). That is how Ramp,
Removal, Protection and the disruption categories are measured.

List a label in `broader` too when its keys cover only part of what it means. Card Advantage is the
example: card draw is a subset of it. The report then shows that label's percentage as coverage,
and the tagged cards the engine doesn't cover as outside its keys rather than as misses.
