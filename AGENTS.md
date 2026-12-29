# Repository guide

KaneEnabler is the root of a pnpm + Turborepo monorepo of trading card game tools — three for Magic:
The Gathering and one for the Pokémon TCG. Each game's rules, card data, and the shared UI are
modelled once in `packages/` and consumed by the apps in `apps/`, so a new tool never re-implements
colour identity, commander legality, counter semantics, or Pokémon deck legality.

## Commands

Run from the repo root unless noted. Turborepo fans each task out per package; add
`--filter <package-name>` to scope to one (package names are each `package.json`'s `name`, not the
directory name).

- Install: `pnpm install` — one root `pnpm-lock.yaml`, one workspace.
- Full gate: `pnpm turbo run lint typecheck test build`, then `node scripts/check-css-tokens.mjs`
  (what CI runs). The second fails on a colour hard-coded in a stylesheet: name it in a token file
  (the script lists them) and read it with `var()`. It fails on a hand-written corner size too: use
  one of the theme's three `--mtg-radius-*`.
- One task everywhere: `pnpm turbo run test` (or `build`, `typecheck`, `lint`).
- One package: `pnpm turbo run test --filter mtg-recommender-server`.
- Dev servers: `pnpm dev` (all, persistent + uncached) or `pnpm --filter <package-name> dev`.
- Format: `pnpm format` / `pnpm format:check` (one root Prettier config; ESLint is per-package).
- Single test file: `pnpm --filter <package-name> exec vitest run <path>`, or `pnpm exec vitest run
<file>` inside the app (omit `run` for watch mode).
- Combined static site: `node scripts/build-platform.mjs` → `dist-platform/` — what the
  `kaneenabler-platform` Render service runs. Only needed when debugging that build.
- Performance tests: `pnpm build:perf && pnpm perf` — see [`docs/performance.md`](./docs/performance.md).
- UI checks (does each page work and look right): `pnpm build:perf && pnpm ui:check` — see
  [`docs/ui-checks.md`](./docs/ui-checks.md).
- Card-data fetch scripts (`prepare-data`, `fetch-cards`) hit Scryfall — read
  [`docs/api-policy.md`](./docs/api-policy.md) before touching them.

Package names: `mtg-recommender-client`, `mtg-recommender-server`, `mtg-time-tracker`,
`mtg-platform-home`, `pokemon-decks`.

## Project layout

- `apps/commander-recommender/` — paste a card list, get ranked Commander suggestions. `client/`
  (React 19 + Vite, Zustand + TanStack) and `server/` (Express 5 + better-sqlite3, no ORM) are
  separate packages.
- `apps/time-counters/` — in-game counter companion for one Doctor Who deck: static
  `public/cards.json`, `localStorage` state, CSS Modules, no backend.
- `apps/home/` — platform landing page and `/profile`; ships inside the combined static site.
- `apps/pokemon-decks/` — Pokémon TCG deck builder: paste a collection for ranked decks, or build
  around one Pokémon. Client-only; card data is a committed TCGdex snapshot (`public/data/`).
- `packages/config/` (`@mtg/config`) — shared tsconfig / ESLint / Prettier / Vitest bases.
- `packages/rules/` (`@mtg/rules`) — CR-cited Magic rules primitives; the one place the rules live.
- `packages/ptcg-rules/` (`@ptcg/rules`) — the Pokémon TCG counterpart: deck-construction and
  format-legality rules for `apps/pokemon-decks`, cited to the official rulebook and Gym Leader
  Challenge's published rules, tested against the app's real card snapshot.
- `packages/card-model/` (`@mtg/card-model`) — face/DFC-aware Scryfall field readers (plain `.js`
  with JSDoc types, not `.ts`).
- `packages/scryfall/` (`@mtg/scryfall`) — the single choke point for Scryfall bulk-data
  fetch/cache plus `User-Agent` (plain `.js` with JSDoc types, not `.ts`).
- `packages/mana/` (`@mtg/mana`) — mana-cost parsing and inlined glyph SVG paths.
- `packages/ui/` (`@mtg/ui`) — shared `Modal`, `ErrorBoundary`, `NavBar`, `SiteFooter`, and
  `theme.css` (the platform theme; the single place a platform colour/font/radius/shadow is
  defined). `src/platform.ts` is the one list of games and tools that the nav and the landing page
  both read — a new tool is registered there, not linked by hand in each app.
- `packages/profile/` (`@mtg/profile`) — Supabase auth and card/combo preference hooks, shared by
  every app.
- `docs/` — phase plan, API policy, audits, and per-feature briefs (see Documents below).
- `scripts/build-platform.mjs` — assembles the combined static site.

Per-app commands, architecture, and rules live in nested guides. Read the relevant one before
working in that app; this file covers only what's shared:

- [`apps/commander-recommender/AGENTS.md`](./apps/commander-recommender/AGENTS.md)
- [`apps/time-counters/AGENTS.md`](./apps/time-counters/AGENTS.md)
- [`apps/pokemon-decks/AGENTS.md`](./apps/pokemon-decks/AGENTS.md)

## Architecture

- **`apps/*` are independently deployable**, each with its own `package.json` name, version, and
  `CHANGELOG.md`; they are not versioned together. Bump the app you changed.
- **Combined deploy:** production serves `apps/home`, `apps/commander-recommender/client`,
  `apps/time-counters`, and `apps/pokemon-decks` (at `/pokemon/`) from one Render static site (`kaneenabler-platform`), so the shared
  Supabase session carries across every tool. Each app still builds standalone at `base: '/'`;
  only `scripts/build-platform.mjs` sets `VITE_BASE_PATH` for a subpath. Read asset and fetch URLs
  back through `import.meta.env.BASE_URL` — a hardcoded `/`-rooted path breaks the subpath build.
- **`packages/*` are internal (`workspace:*`), unpublished.** Vite and `tsc`'s
  `moduleResolution: "bundler"` resolve a package's `exports` straight to `src/index.ts`.
  `rules`, `card-model`, and `scryfall` additionally build real CommonJS into `dist/` for
  commander-recommender/server's bare-Node `tsx` scripts, which cannot load ESM source directly —
  read each `tsconfig.build.json` before changing its module settings.
- **Shared dependency versions live in `pnpm-workspace.yaml`'s `catalog:`** — reference
  `"catalog:"` rather than hand-pinning a second copy, so versions can't drift.
- **`noUncheckedIndexedAccess` is on** (via `packages/config/tsconfig.base.json`). An indexed
  access (`arr[i]`, `record[key]`) is `T | undefined` until proven otherwise — guard it, or assert
  with `!` **plus a comment naming the invariant** that makes it safe. No bare `!`.

## Documents

| Document                                                                         | What it's for                                                                                                                 |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [`docs/handoff.md`](./docs/handoff.md)                                           | The phase plan: target architecture, all seven phases, verification steps                                                     |
| [`docs/api-policy.md`](./docs/api-policy.md)                                     | **Hard rule.** External API limits and etiquette                                                                              |
| [`docs/commander-recommender.md`](./docs/commander-recommender.md)               | Commander recommender's own handoff doc and file map                                                                          |
| [`docs/rules-audit.md`](./docs/rules-audit.md)                                   | Every Magic rules defect found in the incoming code, with file:line citations                                                 |
| [`docs/archetypes.md`](./docs/archetypes.md)                                     | Signal vocabulary: roles, archetypes, qualifiers, and the decks behind them                                                   |
| [`docs/signals-rework.md`](./docs/signals-rework.md)                             | Signal engine rework plan (shipped)                                                                                           |
| [`docs/recommendation-coverage.md`](./docs/recommendation-coverage.md)           | Per-card recommendation coverage plan (shipped)                                                                               |
| [`docs/color-filter-semantics.md`](./docs/color-filter-semantics.md)             | Colour-pip subset semantics brief (shipped)                                                                                   |
| [`docs/control-primitives-migration.md`](./docs/control-primitives-migration.md) | Moving bespoke controls onto `@mtg/ui` (shipped)                                                                              |
| [`docs/state-machine-audit.md`](./docs/state-machine-audit.md)                   | State-machine audit: confirmed defects, product decisions, phased fix plan (shipped; D9 multi-tab sync shipped via issue #92) |
| [`docs/performance.md`](./docs/performance.md)                                   | Automated performance tests: what `perf.yml` measures and how to read its PR comment                                          |
| [`docs/ui-checks.md`](./docs/ui-checks.md)                                       | UI checks: what `ui.yml` checks, and how to accept a screenshot change                                                        |
| [`TODO.md`](./TODO.md)                                                           | Remaining manual and dashboard-only tasks                                                                                     |

**Where truth lives:** [`docs/handoff.md`](./docs/handoff.md) is the phase plan and the record of
what landed; [`docs/api-policy.md`](./docs/api-policy.md) is the hard rule for external calls; the
code wins over any stale comment. Read the relevant doc before starting a fresh session — the
nested guides point inward to these rather than restating them.

## Hard rules

1. **Respect external API limits.** Read [`docs/api-policy.md`](./docs/api-policy.md) before
   touching anything that makes a network call. **Any change to what we call, how often, or what
   triggers a call must be confirmed with the repo owner before implementation** — including
   changes that look incidental, like moving a lookup from a click handler into a route loader or
   a `useEffect`. The riskiest traffic changes don't look like network changes; they look like
   refactors.

2. **Magic rules go in `@mtg/rules`, once.** Every rules primitive cites the Comprehensive Rules
   number it implements and is tested against it. Don't re-derive colour identity, commander
   legality, or counter semantics in an app — if it isn't in the package yet, add it there.
   Pokémon TCG rules follow the same rule in `@ptcg/rules`, citing the official rulebook or the
   format's own published rules verbatim (`packages/ptcg-rules/src/official.ts`, `data/glc.json`).

3. **Don't assume the legacy logic is correct.** Comments that cite CR numbers make code easier to
   audit, not automatically right; several documented defects sit directly underneath a comment
   describing the correct rule. See [`docs/rules-audit.md`](./docs/rules-audit.md).

4. **Never write oracle text from memory.** Copy it out of the card database. Scryfall has moved
   much self-referential wording from card names to "this creature" / "this land", which silently
   broke two rules in the recommender that were written from recall.

## Conventions

- **Comments explain _why_, not _what_.** They are rare and load-bearing; match the existing tone.
- **Semantic Versioning + [Keep a Changelog](https://keepachangelog.com/), per app.** An app's own
  `package.json` `version` is its single source of truth; bump the app you actually changed.
- **A failing typecheck is a real error, not noise.** `strict`, `noUnusedLocals`,
  `noUnusedParameters`, and `noUncheckedIndexedAccess` are all on.
- **Tests live next to the code** as `*.test.{ts,tsx,js}`.
- **Match the surrounding pattern.** Prefer the existing utility or dependency over adding one, and
  keep changes proportional to the ask.
- **Shared versions go in `catalog:`** (see Architecture); don't hand-pin a duplicate.

## Verification

Before calling work finished:

1. Focused checks for the changed area: `pnpm --filter <package-name> exec vitest run <file>` and
   `pnpm --filter <package-name> run typecheck`.
2. The full gate: `pnpm turbo run lint typecheck test build`, then
   `node scripts/check-css-tokens.mjs` — the same commands `ci.yml` runs on every push and PR.
3. For user-visible changes, actually run the app (`pnpm dev`). A clean typecheck and passing tests
   are necessary, not sufficient — they don't catch a CSS rule that silently stopped applying.

`scryfall-fetch-check.yml` runs the real Scryfall bulk-data fetch separately (Monday + manual) and
is the only place the `*.integration.test.ts` suites execute. If a check fails, fix it and rerun;
don't skip the gate.

## PR expectations

- **Traffic changes are called out.** If a PR changes what any app or script calls, how often, or
  what triggers it (hard rule 1), its description says so explicitly and names where the owner
  confirmed it.
- **Evidence, not claims.** List what was run (the focused checks, the full gate) and, for
  user-visible changes, what was exercised in a browser.
- **Changelog and version.** Each app changed in a user-visible way gets a `CHANGELOG.md` entry, and
  a version bump where that app's guide says so.
- **Keep PRs small.** Aim for about 400 changed lines of code or fewer. Split anything larger into
  stacked or sequential PRs (as the `Field` migration was); lockfiles and generated files don't
  count.

## Safety

- Do not commit secrets or credentials, and never put a private token or host in these docs.
- Do not bypass the external-API hard rule (Hard rule 1) or write oracle text from memory (Hard
  rule 4).
- Do not run destructive git or filesystem commands against uncommitted work without confirmation.
- Do not hand-edit generated artifacts; regenerate them:
  - `dist/`, `dist-platform/`, `coverage/`, `*.tsbuildinfo`, `.turbo/` — build and test output
    (gitignored). `dist/` comes from `pnpm turbo run build`.
  - `packages/mana/src/glyphs.ts` — generated and committed; regenerate with
    `pnpm --filter @mtg/mana run gen-glyphs`, and edit `scripts/gen-mana-glyphs.mjs`, not the output.
  - `apps/time-counters/public/cards.json` — generated and gitignored; `ensure-catalog` seeds it
    for dev, `pnpm --filter mtg-time-tracker run fetch-cards` rebuilds the real catalog.

## Environment notes

- The remote sandbox's network allowlist is narrow and changes over time. Which hosts are
  reachable is measured, with dates, in [`TODO.md`](./TODO.md)'s "Sandbox egress" table — check
  there (or test with `curl`) rather than assuming; don't copy the list here.
- A Playwright-launched browser does **not** inherit `$HTTPS_PROXY`: pass
  `proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' }` and
  `--ignore-certificate-errors`, **and** run with
  `PLAYWRIGHT_DISABLE_FORCED_CHROMIUM_PROXIED_LOOPBACK=1` (see `TODO.md` for why both are needed).
- Playwright and Chromium are pre-installed; do not run `playwright install`.
