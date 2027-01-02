# Pokémon Deck Builder technical specifications

**Draft for review · phases 4–7 · baseline [633bda0](https://github.com/mkane848/KaneEnabler/tree/633bda0)**

Today the [recommender](../apps/pokemon-decks/src/engine/recommend.ts) builds legal decks from a
collection. Players can inspect prints, check ownership evidence, export a list and compare it
with [Standard tournament data](../apps/pokemon-decks/public/tournaments/standard.json).
Tournament insights have no effect on construction or rank. This proposal extends that workflow.
Keep [#102](https://github.com/mkane848/KaneEnabler/issues/102) open for competitive construction.

## Decisions for review

| Decision | Proposed starting point | Consequence |
| --- | --- | --- |
| Default ranking | Keep Build With What I Own unchanged | Existing results remain reproducible without tournament data |
| Competitive reach | Allow zero owned cards, Standard only | Show the full acquisition gap before the player opens a deck |
| Balanced reach | Require verified ownership of at least one main-line copy | Ambiguous imports can reduce the result count |
| Editing | Require explicit application of every substitution | Players control changes to their strategy |
| Prices | Start with manual USD quotes, local only | No automatic market values or provider costs |
| Library | Explicit account saves, local play always available | No silent collection upload or background sync |

All thresholds, weights and limits below are proposals. The [API policy](./api-policy.md)
governs every release. Confirm changes to sources, request triggers, volume and persistence
with the owner before implementing them. Review provider rights separately. Approval of this
document alone enables no requests. Use checked-in or synthetic fixtures throughout development.

## Shared contracts

- Keep construction, scoring and draft operations pure in `apps/pokemon-decks/src/engine`.
  React owns selection and dialogs. TanStack Query owns remote data. Keep legality in
  `@ptcg/rules`. Use the active format pool and rerun `validateDeck` before export.
- Represent a line by exact `PtcgCard.id`, count and slot. Preserve distinct prints in drafts
  and exports. A normalized name can join a statistic, never identify a particular printing.
- Use the existing `indexEvidence` allocation across the entire list. Split copies into
  confirmed, needs review and missing. Their sum must equal the deck size. Never spend one
  physical copy twice. Count interchangeable basic Energy by type as today.
- Bind derived results to format, catalog revision, collection revision and applicable sample
  dates/content revision. Clear obsolete results on changes. Keep raw collections, quotes and
  account identifiers out of URLs, analytics, external requests to card providers and logs.
- Reuse card previews, details and print links. Every action works by keyboard and touch.
  Explain unavailable actions inline and announce recalculations without moving focus.

## 4. Competitive recommendations

### Data and controls

Add a mode selector beside the collection action. Keep the choice in session. Preserve direct
Build around for any supported attacker. Changing format resets unsupported modes with a reason.

Reuse the validated `parseSample` result under `['ptcg-tournaments', 'standard']`.
Today only expanding Tournament insights starts this read. **Proposed new trigger** is explicit
selection of Competitive or Balanced, sharing the same in-flight request and session cache.
No mount, hover, focus, interval or automatic retry requests. No browser call to Limitless.
Keep the monthly import, endpoints, request ceiling and attribution unchanged. Confirm the
intended aggregate use against the [source policy](./api-policy.md) before rollout.

Require Standard, a deployed sample, valid dates and a latest event date within 45 UTC days
(inclusive, no future dates). On failure, explain why and offer the collection ranking under
its own label. Offer manual retry for transport errors. Never report a missing signal as zero.
Expanded and GLC retain their current behavior.

### Matching and construction

1. Index retained archetypes by normalized Pokémon name once per sample. Start from existing
   attacker candidates. Competitive can start with an empty collection. Balanced checks
   verified main-line ownership on the completed candidate. Preserve existing dislike filters.
2. Require the attacker in at least 80% of the archetype's lists. For evolution decks also
   require a pre-evolution from the resolved line in at least 50%. Show all plausible matches
   when more than one survives. Require selection to score an ambiguous match. Keep unmatched
   or ambiguous decks available separately through the heuristic builder. Label matches inferred.
3. Resolve reported Trainers to legal cards in the current pool. Skip ambiguous functional
   variants, unknown roles and illegal cards. Prefer a confirmed owned equivalent, then stable
   print ID. Show how many reported names were omitted. Require at least one resolved Trainer.
4. Build the existing baseline and one guided variant per matched attacker. Keep the evolution
   line and Energy requirements. Within each existing Trainer role, try cards by descending
   inclusion fraction, then name. Target modal copies within remaining role capacity and legal
   limits. Fill gaps with the current builder. Do not force all reported cards into one list.
5. Reject invalid variants. Score both valid variants, keep the best per attacker name and
   return at most 40. Tie-break on verified copies descending, attacker name then print ID
   ascending, then prefer baseline. No iteration over raw tournament lists.

### Ranking and explanation

Use unrounded values in [0,1] for ordering. Expose each input and weight in the score breakdown.

| Input | Definition |
| --- | --- |
| H | Current `scoreDeck` result, including its estimated ownership component |
| V | Confirmed copies divided by 60 |
| T | For resolved Trainers, sum of inclusion fraction × min(deck count, modal copies), divided by sum of inclusion fraction × modal copies |
| P | Archetype list count divided by the largest retained archetype list count |

Group T by name and count each target once, even if it fills several roles. A zero denominator
makes the candidate unscored. Display raw list share separately from normalized P.

- **Build With What I Own** calls the unchanged `recommendDecks` path with H and its existing
  name-based eligibility. Keep its current sorting and evidence display.
- **Competitive** uses `0.80 T + 0.20 P`. Collection proximity breaks ties only.
- **Balanced** uses `0.50 V + 0.40 T + 0.10 P`. Prefer confirmed ownership over estimates.

Example from the December 3–30, 2026 snapshot, credited to Limitless. Dragapult accounts for
441 of 5,455 lists across the 20-event sample (8.1%). All 441 Dragapult lists include
Boss’s Orders, typically three copies. Two copies contribute 2 to T's numerator and 3 to its
denominator. Show that one-copy difference and the change in confirmed ownership alongside it.
Typical counts are modes among users of each card. The aggregate has no Energy distribution,
joint card frequencies, finishes or win rates. Never label a generated list a tournament winner
or its score a probability. Update About and the insights panel to describe the chosen mode.

**Acceptance.** Freeze default results on representative collections. Test empty collections,
shared support Pokémon, conflicting prints, rotation, invalid variants, sample age at 45/46 days,
the arithmetic above and stable ties. Verify one shared read and zero third-party data calls
under mode switches. Benchmark a full Standard pool against the baseline before enabling.

## 5. Deck editing and substitutions

Opening Edit copies the selected result into a session draft. Keep the original immutable.
Store schema version, format, attacker ID, exact lines, locked counts, excluded print IDs and
a revision. Support undo of the last 20 edits and reset. Warn before discarding unsaved edits.

- **Lock** fixes that printing and count during rebuilds. **Exclude** removes a print from
  future proposals. A separate, clearly labeled option excludes all prints of a name.
  Reject conflicting actions with an explanation. Never silently unlock a card.
- Mark the chosen attacker, required evolution path and minimum attack Energy as essential
  to the selected strategy. Mark other slots flexible unless locked. Explain the dependency
  when removal breaks the strategy. A strategy warning is distinct from a rules violation.
- For a missing copy, first offer unused confirmed equivalents using existing print comparison
  and legality checks. Incomplete evidence requires review. Next offer owned alternatives
  sharing a role, checking evolution, Energy and format constraints. Label functional changes
  explicitly. Rank by confirmed gap closed, then least loss of Trainer fit when available,
  then ID. Never infer identical effects from role or name alone.
- Preview quantity, changed effects from catalog text, role coverage, attack requirements,
  ownership, validity and score deltas. Apply a chosen swap atomically against its draft
  revision. Reject stale previews. Preserve a draft even when no legal replacement exists.
- After each edit recompute evidence, dependencies, counts, validation and available metrics.
  Permit incomplete drafts. Disable playable export until 60 cards pass validation.
  Show violations and allow undo. A manual edit never changes the original recommendation.

**Acceptance.** Cover locked conflicts, duplicate prints competing for one owned copy, singleton
and restricted cards, broken evolutions, impossible Energy requirements, stale suggestions,
undo, invalid export and a valid export round trip. Verify the editor works offline with loaded data.

## 6. Pricing and acquisition

Start with a local quote editor on the missing-cards view. Key quotes by exact print, finish,
condition, region and currency. Store integer cents, quantity available, UTC observation time
and source (`manual` initially). Require nonnegative safe integers for price and positive
integer quantity. Reject overflow. Use one US/USD scenario at a time. No exchange conversion.
Allow clearing all local prices. Exclude shipping, tax and fees and say so next to totals.

1. Compute full replacement cost independently of ownership. For incremental cost price the
   missing copies only, then show a conservative scenario adding every copy needing review.
   Allocate each quote's capacity once per scenario, cheapest eligible units first.
2. Treat absent, expired (over 30 days for manual quotes), incompatible or insufficient quotes
   as unknown. Display known subtotal and unpriced quantity. Never imply unknown cards are free.
   Example with two missing and one uncertain at $1.25 each, three available, gives $2.50 missing
   and $3.75 conservative. With two available, the conservative total remains incomplete.
3. Compare legal verified equivalent printings under the same purchase assumptions. Show savings
   and preview the resulting list using phase 5. Keep original prints until confirmation.
4. Apply an optional budget to the conservative incremental total. Separate within budget,
   over budget and incomplete estimates. Include exact equality. Keep unpriced results visible
   in the incomplete group. Never change rank or the deck merely because a quote exists.

### Optional provider adapter

A future server adapter would accept a bounded list of print and variant IDs on explicit
Refresh prices and return quotes with provider, timestamp, expiry and attribution or per-item
unavailability. Keep keys server-side. Never send raw collections, account IDs or deck names.
No adapter is approved. [Pricing sources and constraints](./api-policy.md#pokémon-pricing-candidates--no-integration-approved)
must be reviewed before writing a client. Record permitted display, caching, storage, deletion,
attribution, quotas and spending limits in policy and enforce them with tests before activation.
Stop on throttling or permission failure. Preserve manual input. No scraping or fallback feed.

**Acceptance.** Test the example, rounding at input, zero prices, expired quotes, mixed currency,
shared capacity, exact budgets, invalid equivalents and unavailable providers with no network.

## 7. Saved decks, collections and progress

Reuse the existing Supabase session and profile package. Guests retain local play and the current
`pokemon-decks:collection:v1` entry. Signing in alone transfers nothing. Preview parsed items,
unresolved counts and destination before explicit import. Leave the local copy intact.

| Proposed table | Fields beyond owner, UUID and timestamps |
| --- | --- |
| ptcg_collections | name, revision, versioned items with print ID or unresolved name, count and evidence kind |
| ptcg_saved_decks | name, revision, nullable collection reference, versioned phase 5 draft, catalog revision |
| ptcg_deck_progress | deck and collection IDs and revisions, format, catalog revision, confirmed/review/missing counts, optional sample dates, archetype ID and fit |

- Use migrations with owner-scoped foreign keys, row-level security for every operation
  (`auth.uid() = user_id` for access and writes) and no anonymous access. Validate schema,
  payload size and counts server-side. Start with 20 collections, 100 decks per account and
  50 progress entries per deck. Review storage costs and payload caps before migration.
- Proposed reads occur on opening Library, selecting a record or requesting history. Paginate
  summaries 20 at a time. Scope cache keys to user ID and clear on logout or account change.
  No polling. Explicit Save, Duplicate, Record progress and Delete are the only writes apart
  from confirmed import. Never sync price data, raw pasted text or tournament lists.
- Compare expected revision on write, increment atomically and deduplicate retries by operation
  ID. On conflict offer reload or save as a copy. Keep local edits on failure. Revalidate
  loaded IDs against the current catalog and flag unresolved records without replacing them.
- Record progress atomically against saved revisions. Prune oldest entries at the cap.
  Show changes in confirmed copies and distinguish changes to deck, inventory and catalog.
  Compare against a newer sample only on explicit request using phase 4 gates. Label differing
  samples and unmatched archetypes. Never rewrite the saved deck during comparison.
- Confirm deletion with affected history counts. Deleting a collection unlinks decks and
  removes its progress. Deleting a deck removes its history. Cascade account deletion.
  Offer optional preference-based tie breaking using existing likes only in the new modes,
  after score and coverage. Keep the current dislike behavior and reveal the tie breaker.

**Acceptance.** Exercise two users and a guest against local Supabase, including cross-owner
references, concurrent edits, duplicate retries, quota boundaries, account switching, deletion,
catalog drift, offline recovery and opt-out. Assert zero cloud collection writes on sign-in.

## Delivery and rollback

Split each row into separate PRs at the indicated boundaries. Target at most 400 changed lines
per PR including tests. Use the repo template, colocated tests and the normal verification gates.

| Phase | Suggested PR sequence |
| --- | --- |
| 4 | Matching fixtures → scoring → guided builder → mode controls → explanations and regression checks |
| 5 | Draft reducer → dependency checks → equivalent swaps → role suggestions → editor and export |
| 6 | Manual quotes → totals → budget UI → cost-aware swap previews. Revisit provider rights separately |
| 7 | Owner policies and migrations → storage operations → library → history → sample comparisons → preference ties |

Gate each new UI independently. Disable affected entry points on regression, preserve existing
exports and local data, and retain read access to saved records during rollback. Ship additive
schema changes first. Review destructive migrations separately. A failed provider review blocks
only the dependent integration.
