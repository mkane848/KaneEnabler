# External API Policy

**This is a hard rule for this project.** Every external data source we call has published limits
or a stated etiquette, and we abide by them.

> **Any change to what we call, how often, or what triggers the call must be confirmed with the
> repo owner before implementation** — including changes that look incidental, such as moving a
> lookup from a click handler into a route loader, a `useEffect`, or a prefetch.

The reason this is a written policy rather than a habit: the riskiest changes to outbound traffic
don't look like network changes. They look like refactors.

## Sources and their contracts

### Scryfall

| Constraint | Detail                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rate       | ≤10 requests/second sustained (100ms spacing). `/cards/search`, `/cards/named`, `/cards/random` and `/cards/collection` are capped tighter at 2/second (500ms).                                                                                                                                                                                         |
| Headers    | A descriptive `User-Agent` **and** an `Accept` header on **every** request. Scryfall answers HTTP 400 without them — this broke a real deploy of the recommender.                                                                                                                                                                                       |
| Caching    | Cache downloaded data locally for **at least 24 hours**. Prices update once daily; fetching more often gains nothing. Both apps pass `minAgeMs: 24h` to `ensureOracleCardsSnapshot`, and the recommender keeps its copy in Render's build cache (`$XDG_CACHE_HOME`).                                                                                    |
| Bulk       | For mass lookups (names, images, prices), use the bulk-data exports. Never loop per-card against the API.                                                                                                                                                                                                                                               |
| Backoff    | On 429 or 503, retry with exponential backoff and jitter — or don't retry at all.                                                                                                                                                                                                                                                                       |
| Images     | Image URLs come from the bulk data (recommender `image_uri`, time-counters `imageSmall` via `@mtg/card-model`'s `frontImageUri`) and the visitor's browser loads them straight from Scryfall's image CDN; nothing is re-hosted. Lazy in the recommender, so only cards on screen are requested. Recorded 2026-11-28; the practice predates this policy. |

**Image crops:** never crop a full card image, because that clips the artist and copyright
line, which Scryfall's image rules forbid. A cropped banner uses the `art_crop` image with the
artist and copyright credited beside it (the recommender's `CardArt`); a small thumbnail shows the
whole card. Added 2026-12-13.

**Enforced in:** `packages/scryfall` (`@mtg/scryfall`) — the bulk-data snapshot fetch/cache
mechanics (`ensureOracleCardsSnapshot`) and the `User-Agent` formatter (`buildUserAgent`) both apps'
fetch scripts use. Not a hard rule that every Scryfall call routes through it: each app's own
companion fetches (HKH's creature-type catalog and re-skinned-name lookups in `fetch-scryfall.ts`)
call `fetch()` directly, since they aren't duplicated between the two apps — but they build their
headers from this package too, so a `User-Agent` fix here reaches every request, not just the bulk
download.

### Commander Spellbook

The politeness measures here are the reason calling them is acceptable at all. From
`apps/commander-recommender/server/src/services/spellbook.ts:1-17`:

| Constraint | Detail                                                                                                                                                                                                                            |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger    | **Click-only.** Never on page load, never on a timer, never as part of generating a recommendation.                                                                                                                               |
| Endpoint   | `find-my-combos` — the endpoint built for this exact question. Do not crawl their database.                                                                                                                                       |
| Caching    | 1 hour, keyed on commander names + card set, in a SQLite file (`server/data/spellbook-cache.sqlite`) so answers and the cooldown survive a process restart. Repeat clicks cost them nothing; expired entries are pruned on write. |
| 429        | Surface their `Retry-After` and **stop** — no automatic retry, and the server holds a cooldown until that window passes (60s if the header is missing).                                                                           |
| Dedup      | Identical concurrent lookups share one in-flight request instead of racing two.                                                                                                                                                   |
| Bounds     | `MAX_CARDS = 250`; 12s request timeout.                                                                                                                                                                                           |
| Identity   | Identifying `User-Agent` naming the app and linking the repo.                                                                                                                                                                     |

**Favorited combos must render from a stored snapshot, never a live call.** See
[`handoff.md`](./handoff.md) Phase 7.

### Archidekt

The repo owner's own public Commander decks, imported with their deck tags and card categories as a
recommender baseline (`apps/commander-recommender/server/baseline/archidekt/`). **Shipped
2026-11-30.** The owner confirmed the trigger, scope and endpoints that day. Archidekt publishes no
rate limit for this API, so every bound below is our own.

| Constraint | Detail                                                                                                                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger    | **Dev script and manual workflow only:** `pnpm --filter mtg-recommender-server run import:archidekt`, or the `archidekt-refresh.yml` `workflow_dispatch`. Never at runtime, never scheduled, never in CI. |
| Endpoints  | `GET /api/decks/v3/?ownerUsername=<owner>&deckFormat=3` (listing, about 60 per page) and `GET /api/decks/<id>/` (detail). Nothing else: no card images, no search.                                        |
| Scope      | Unauthenticated, public and unlisted decks of the configured owner only. Private decks are skipped and logged, never fetched with a token.                                                                |
| Volume     | Incremental: listing pages plus one detail request per deck whose `updatedAt` moved. An unchanged refresh is a single request. `--force` re-fetches every deck.                                           |
| Pace       | Strictly sequential, at least 1s apart, with a 15s timeout.                                                                                                                                               |
| Bounds     | `MAX_PAGES = 10`, `MAX_DECKS = 300`. `next` links are re-rooted on our own base URL, and a link to another host is refused.                                                                               |
| 429 / 503  | Report `Retry-After` and **stop the run**. No retry.                                                                                                                                                      |
| Identity   | `buildUserAgent` from `@mtg/scryfall` (version read from the server's `package.json`) plus `Accept: application/json` on every request.                                                                   |

**Enforced in:** `server/scripts/archidekt/client.ts`, tested against a local stand-in server in
`client.test.ts`. The tests assert the headers on every request, the spacing, that a 429 stops the
run without a retry, and the pagination bounds. The snapshot stores names and ids only, never
Archidekt's oracle text.

### EDHREC

**Not built, and not to be built without explicit confirmation.** A non-functional, `disabled`
placeholder button sits in `ComboFinder.tsx`. The instruction on record is that this should wait
until it can be done responsibly — not that it is ruled out in principle. When it is built, it
should follow the Spellbook shape: click-triggered, per-commander, cached, identified,
rate-respecting. Never bulk, never scraped.

### Wizards of the Coast / Academy Ruins (Comprehensive Rules)

The CR is ingested as a **vendored snapshot** committed to the repo
(`packages/rules/data/cr-<version>.json`), refreshed at most once per CR release (roughly 4× a
year) via a scheduled workflow that opens a PR. Runtime never fetches rules. **Shipped 2026-11-25**
(Phase 3a); sources, cadence and trigger confirmed with the repo owner that day.

| Constraint  | Detail                                                                                                                                                                                                                                                                                                                                                         |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger     | The monthly `cr-refresh.yml` check (1st, 14:00 UTC) plus manual `workflow_dispatch` / local `pnpm --filter @mtg/rules run ingest:cr`. Never at runtime, never per build.                                                                                                                                                                                       |
| Discovery   | One GET of `magic.wizards.com/en/rules` per check, to read the current official `.txt` link.                                                                                                                                                                                                                                                                   |
| Primary     | One GET of the `media.wizards.com/…/MagicCompRules <YYYYMMDD>.txt` per refresh — Wizards' own text is the source of record.                                                                                                                                                                                                                                    |
| Cross-check | `api.academyruins.com` (`/cr`, `/cr/glossary`, `/cr/toc`) at ingestion only. AGPL-3.0: verification source, **none of its data is vendored**. Rule set and rule text must match exactly; examples are checked directionally and glossary/toc as warnings, because their own parse has known artifacts (dropped trailing examples, a "Credits" glossary entry). |
| Volume      | ~4 refreshes/year × 4 requests; the monthly check is 1 request when nothing changed.                                                                                                                                                                                                                                                                           |

Distribution follows the [WotC Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy):
free, carrying the unofficial-content notice, no WotC logos or trademarks. Both apps already ship
this disclaimer in their About dialogs — keep it there.

### TCGdex (Pokémon card data)

The Pokémon app serves [a pinned snapshot](../apps/pokemon-decks/public/data/index.json)
of the [TCGdex database](https://github.com/tcgdex/cards-database) from its own origin.
The browser never queries the TCGdex data API. It does request visible images from the
[asset CDN](https://tcgdex.dev/assets), including when a 150 ms hover or focus preview opens
or a player opens details. No preloading. Image and source links require explicit navigation.
See [#236](https://github.com/mkane848/KaneEnabler/pull/236) and the
[projection change](https://github.com/mkane848/KaneEnabler/pull/238).

The owner confirmed the source and refresh policy on 2026-11-27.
The [original Pokémon TCG dataset](https://github.com/PokemonTCG/pokemon-tcg-data#readme)
now serves historical compatibility and announces a 2027-03-01 API shutdown.

The [pinned MIT license](https://github.com/tcgdex/cards-database/blob/29eea8e833ef6054ca3bf0037e0e14e4680af28a/LICENSE)
travels with the [published database](../apps/pokemon-decks/public/TCGdex-LICENSE.txt).
Keep the notice outside the regenerated data directory. Check upstream license changes at refresh.
[Third-party rights](https://github.com/tcgdex/cards-database#licenses) remain separate.
TCGdex cannot grant permission for artwork or marketplace data. Keep the existing attribution
and unofficial-content notice. No copying artwork into the repo, proxying or republishing it.

| Constraint | Detail                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Published  | From [tcgdex.dev/faq](https://tcgdex.dev/faq) (read 2026-11-27): _"There are no published hard rate limits, but please be considerate. For bulk data needs, cache responses locally rather than fetching the same data repeatedly."_ A vendored snapshot is the strongest form of that.                                                                                                                       |
| Source     | One `git clone --depth 1` of the database repo per refresh (`apps/pokemon-decks/scripts/build-snapshot.mjs`), plus one GET of the image manifest `assets.tcgdex.net/datas.json` with an identifying `User-Agent` — the manifest is how TCGdex's own API decides which cards have an image. **No requests to `api.tcgdex.net`.** The repo's files are TypeScript modules; they are parsed, never executed.     |
| Trigger    | The [monthly workflow](../.github/workflows/pokemon-data-refresh.yml) (2nd, 15:00 UTC, opens a PR) plus manual `workflow_dispatch` / local `pnpm --filter pokemon-decks run build-snapshot`. Never at runtime, per build, or per deploy.                                                                                                                                                                                                            |
| Images     | **Same arrangement as Scryfall's, owner-approved 2026-11-28.** The snapshot stores each card's image base URL (`assets.tcgdex.net/en/<series>/<set>/<number>`, only for cards the manifest lists, plus the two sets TCGdex's compiler exempts); the visitor's browser loads `…/low.webp` straight from TCGdex's CDN, lazily, only for cards on screen. Missing or failed images fall back to the card's text. |
| Volume     | ~12 refreshes/year, each one clone and one manifest GET.                                                                                                                                                                                                                                                                                                                                                      |

**One-time source, 2026-11-27:** TCGdex doesn't mark Black & White-era ACE SPEC cards. Their ids
were read once from the [legacy dataset](https://github.com/PokemonTCG/pokemon-tcg-data) (29 Black & White and XY
set files via `raw.githubusercontent.com`, each card's `subtypes`), confirmed with the repo owner,
and vendored as ids and names only in `packages/ptcg-rules/src/data/legacy-ace-specs.json`. Those
sets never change, so there is no refresh and nothing calls that repository again.

Attribution: the app footer credits TCGdex as the card-data source. TCGdex is a fan database, not
The Pokémon Company — the app also carries an unofficial-content notice.

### Limitless (Pokémon tournament decklists)

The [first import](https://github.com/mkane848/KaneEnabler/pull/235) and
[comparison panel](https://github.com/mkane848/KaneEnabler/pull/241) use different paths.

- The browser loads the deployed [Standard aggregate](../apps/pokemon-decks/public/tournaments/standard.json)
  on first expansion of Tournament insights. It shares the result for the query client’s lifetime.
  Failures require explicit retry. No Limitless API request originates in the browser.
- [Print links](../apps/pokemon-decks/src/lib/printLink.ts) use the
  [Limitless card directory](https://limitlesstcg.com/cards) and verified expansion codes,
  for example [TEF 104](https://limitlesstcg.com/cards/TEF/104) and
  [TEF 193](https://limitlesstcg.com/cards/TEF/193). Only an explicit click navigates.
  Send no referrer, collection or account fields. No preview fetch, link checker, scraping
  or extracting prices. Omit ambiguous codes, unknown expansions and unsupported numbers.
  See [#243](https://github.com/mkane848/KaneEnabler/pull/243).
- Only the refresh script reads [tournaments and standings](https://docs.limitlesstcg.com/developer/tournaments.html).
  The [aggregator](../apps/pokemon-decks/scripts/tournamentDecks.mjs) uses events aged 2–30 days
  with at least 16 players. It selects up to 20 by size, requires 60-card lists and retains
  archetypes with at least 10 lists and cards used by at least 10% of those lists.
  Counts are by name. Typical copies are the mode among lists using the card, ties favor more.
  Energy contributes to the size check only. There are no win rates or individual lists in the output.

Decklists from online tournaments hosted on [Limitless](https://play.limitlesstcg.com), so the
Pokémon deck recommender can learn which Trainers real decks run (issue #102). Source, format and
cadence confirmed with the repo owner on 2026-12-29.

| Constraint | Detail                                                                                                                                                                                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Published  | No key is needed for these two endpoints ([developer docs](https://docs.limitlesstcg.com/developer.html)). The recorded `RateLimit-Policy` was **50 requests per 5 minutes**. Live headers govern. Stop if the allowance tightens. The [terms](https://play.limitlesstcg.com/tos) (2021-02-28) don't mention the API, and nothing is said about caching or credit. Read 2026-12-30. Silence does not establish redistribution rights. Confirm coverage before extending use or distributing additional data. |
| Trigger    | The [monthly workflow](../.github/workflows/pokemon-tournament-refresh.yml) (3rd, 15:00 UTC; opens a PR) plus manual `workflow_dispatch` / local `pnpm --filter pokemon-decks run build-tournament-decks`. Never at runtime, per build, per deploy, or in ordinary CI.                                                                                                  |
| Endpoints  | `GET /api/tournaments?game=PTCG&format=STANDARD&limit=500` (one page) and `GET /api/tournaments/<id>/standings`. Nothing else: no `/games/<id>/decks` (it needs a key) and no scraping of `limitlesstcg.com`.                                                                                                                                      |
| Scope      | **Standard only.** Expanded, GLC or a faster cadence is a new decision for the owner.                                                                                                                                                                                                                                                    |
| Volume     | About 21 requests a month: one listing and the standings of up to 20 events. `MAX_REQUESTS = 25` per run.                                                                                                                                                                                                                                |
| Pace       | Strictly one at a time, at least 7s apart (about 43 per 5 minutes), with a 30s timeout.                                                                                                                                                                                                                                                  |
| Failures   | A 429, any other error status, a timeout or an unexpected answer **ends the run**. No retry; the client refuses further calls.                                                                                                                                                                                                           |
| Privacy    | Standings carry each player's handle, name and country. The client returns only the archetype and the cards, so **no player detail is stored, logged or committed**.                                                                                                                                                                     |
| Credit     | "Tournament data from Limitless" appears in the app footer and About dialog when the sample is deployed.                                                                                                                                                                                                                    |
| Identity   | `KaneEnabler-pokemon-decks/<version>` with the repo link, plus `Accept: application/json`, on every request.                                                                                                                                                                                                                             |

**Enforced in:** `apps/pokemon-decks/scripts/limitlessClient.mjs`, tested against a local stand-in
server in `limitlessClient.test.mjs`: the headers, the spacing, one request at a time, stopping for
good at the first failure, the request cap, and that no player detail comes back.
`tournamentDecks.mjs` keeps only archetypes with 10 or more lists, so none describes one player.

### Pokémon rules references

Use [the rules package](../packages/ptcg-rules/src/official.ts). Its official
[rulebook](https://www.pokemon.com/static-assets/content-assets/cms2/pdf/trading-card-game/rulebook/dlr_rulebook_en.pdf)
and [ban list](https://www.pokemon.com/us/pokemon-tcg-banned-card-list) citations still have
pending quotations. Use owner-supplied text. Do not automate access around bot protection.
[Gym Leader Challenge rules](https://gymleaderchallenge.com/rules),
[FAQ](https://gymleaderchallenge.com/faq) and [ban list](https://gymleaderchallenge.com/ban-list)
are recorded in [the local fixture](../packages/ptcg-rules/src/data/glc.json). No runtime lookup.

### Supabase

Profiles are live. [Pokémon preferences](../supabase/migrations/20261130193024_ptcg_card_preferences.sql)
store user IDs, names of cards and sentiments. The collection stays in the browser.
Reuse the existing session and per-user TanStack Query cache. Follow the project's
[usage limits](https://supabase.com/docs/guides/platform/manage-your-usage),
[Auth limits](https://supabase.com/docs/guides/auth/rate-limits) and
[row-level security guidance](https://supabase.com/docs/guides/database/postgres/row-level-security).
Never put service credentials in the client. Cloud collections, new queries and write triggers
require separate owner confirmation before implementation.

### Pokémon pricing candidates — no integration approved

- [TCGdex market fields](https://tcgdex.dev/markets-prices) describe available data.
  The [upstream rights notice](https://github.com/tcgdex/cards-database#licenses) explicitly
  defers to TCGplayer and Cardmarket terms. Neither a data field nor public visibility grants
  downstream display, retention or redistribution rights.
- [TCGplayer](https://docs.tcgplayer.com/docs/getting-started) currently states it is not
  granting new API access. Do not reuse someone else's credentials. [Scrydex plans](https://scrydex.com/pricing)
  describe paid credits. No plan, license, caching rights or spend have been approved here.
- Use player-entered prices or synthetic fixtures only. No price page scraping, third-party
  mirrors, automatic price lookups, credentials, bulk imports or redistribution. Before enabling
  a feed, document the provider's current terms, permitted uses, endpoints, trigger, rate and
  spend ceilings, retention, attribution, deletion and error behavior. Obtain any required
  rights and owner confirmation. See [the pricing specification](./pokemon-roadmap.md#6-pricing-and-acquisition).

**Audit on 2027-01-02.** Compared the last policy edit in `0065fa7` with `633bda0`.
No additional external request sites landed in that interval. The entries above reconcile
previously shipped integrations and reference material. The [proposed features](./pokemon-roadmap.md)
do not expand the current allowlist. Provider documentation review did not exercise live APIs.

## Known violations to fix

1. ~~**Stale `User-Agent`.**~~ **Fixed.** `fetch-scryfall.ts` and `fetch-card-data.mjs` now derive
   their version from their own app's `package.json` via `@mtg/scryfall`'s `buildUserAgent`, so it
   can't drift the way `CommanderIHardlyKnowEr/1.0.0` did while the app moved on to 1.7.1.
   `spellbook.ts` is the one exception, and stays hand-synced on purpose: it lives in `server/src/`,
   inside `tsconfig.build.json`'s `rootDir`, so importing `../../package.json` there would
   reintroduce the exact `__dirname`/`rootDir` mismatch that broke a deploy once (see its own
   comment). Its version was bumped to 1.7.1 as part of this fix, but will drift again the same way
   until something resolves that constraint — it already has once, re-synced to 1.8.0 by hand at
   that release; the same manual step is needed at every one after, until it is.

2. ~~**Per-process in-memory Spellbook cache.**~~ **Fixed 2026-11-25 (owner sign-off).** The cache
   and the 429 cooldown live in `server/data/spellbook-cache.sqlite` (`spellbookCache.ts`), so a
   process restart forgets neither. Deliberately not an external store: Render's free tier has an
   ephemeral filesystem, so a redeploy starts the cache empty — bounded by the 1-hour TTL — and a
   Supabase/Key Value store would add credentials and a failure mode for a cache whose job is
   politeness. (The audit's "N users = N calls" framing was partly off: one process already shared
   the Map across users; the real loss was cache-on-restart.)

## Regression guards

These belong in CI so the policy survives future refactors:

- **Landed:** `apiPolicy.test.ts` (`apps/commander-recommender/server/src/`) statically scans the
  whole workspace and fails if any file issues a request (`fetch`, `http(s).get/request`, XHR,
  `sendBeacon`) without being on its `ALLOWED_CALL_SITES` list, each entry with the reason it may
  call out. Every third-party entry must build a `User-Agent`; for `@mtg/scryfall`'s
  `bulkData.js`, which forwards headers its callers supply, the check moves to every caller.
  A new call site therefore fails CI until someone adds it to the list — which is the moment to
  read this policy and confirm the change with the repo owner.
- **Landed:** `spellbookConsent.test.tsx` (`apps/commander-recommender/client/src/`) renders the
  whole recommender through the real router, with a list submitted, results on screen, search
  params in the URL, and the explanation panel open, and asserts that nothing reaches
  `/api/combos` until "Find combos" is clicked. Exactly one request follows the click.
  `ComboFinder.test.tsx` pins the component's own click-consent rules. This one catches the
  regression that looks like a refactor: a combos query moved into a route loader, a prefetch, or
  an `enabled` default.
- **Landed:** `.github/workflows/scryfall-fetch-check.yml` runs the real Scryfall fetch (not just
  the import against a file already on disk) weekly, separate from the main CI workflow so a normal
  PR generates no extra Scryfall traffic — confirmed with the repo owner before implementation, per
  this doc's own rule, including the cadence. Catches a bad _fetch_ (a changed bulk-data shape, a
  moved field) via each script's own floor check before a real deploy hits it. The same workflow now
  also runs `recommend.integration.test.ts` (`server/src/routes/`) right after the fetch, exercising
  the whole `/api/recommend` pipeline against real freshly-imported data — that test `skipIf`s itself
  everywhere else, since normal CI and fresh clones have no seeded database.
- **Landed:** `ComboFavoriteButton.test.tsx` (`client/src/components/`) stubs `global.fetch` to throw
  and asserts a favourited combo still renders — liked, disliked, or neither — from
  `useComboPreferences`' stored `snapshot` alone, with zero network calls. There's no dedicated
  favourites-browsing page yet (`ComboFinder.tsx` only fetches live results after an explicit
  click), so this is the one component that reads a stored combo preference back today.
- **Landed:** `ComboFinder.test.tsx` (`client/src/components/`) asserts no combo lookup happens until
  the button is clicked, and that changing the submitted list requires a fresh click rather than
  reusing the previous consent.
- **Landed:** `spellbook.test.ts` (`server/src/services/`) asserts a 429 holds a server-side cooldown
  (no further calls until it expires) and that identical concurrent lookups share one request.
