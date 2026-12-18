# Performance tests

`.github/workflows/perf.yml` measures the combined static site on every PR that touches `apps/`,
`packages/`, the lockfile or `scripts/perf/`, and on every push to `main`. It is report-only: the
numbers go in the job summary and a sticky PR comment, and the job fails only when a scenario can't
run at all.

## What it measures

Chromium on a slow-phone profile (4x CPU slowdown, Lighthouse's slow-4G throttle, a 412 px wide
screen), 7 runs per build, medians reported:

- **Load:** FCP, LCP, Ready (when the scenario's own content first appears, such as a signed-in
  profile's saved cards), TBT (blocking time after first paint), CLS and JavaScript bytes
  transferred.
- **Interactions:** for each scripted step, the slowest event it produced (the measure INP uses;
  0 means everything finished under 16 ms) and, where the step waits for something to appear, how
  long that took.

Scenarios (`scripts/perf/perf-test.mjs`): Home and Profile, each signed out and signed in (the
signed-in profile reads 40 saved cards, 8 combos and 12 Pokémon cards),
Commander Recommender landing, Commander Recommender results (a 60-card list pasted and a generated
400-commander reply, then a colour filter and a sort; the reply arrives with no network delay, so this
times the client's own work), Time Counters with a saved game of 40 suspended cards (Next turn, close the summary,
expand a card, add a counter, open Add a card and search the 16k-card catalog), and Pokémon Decks
with a saved 120-line collection (first recommendations on load, then edit and Find decks), and its
build page (search for an attacker, then pick one so the deck is built).

## Reading the PR comment

On a PR, the base and head builds run alternately on the same runner, and each metric gets a
Mann-Whitney p-value. A change is marked **better** or **worse** only when p < 0.05, so a
difference smaller than run-to-run noise is never called out. Absolute numbers drift between runner
machines; the side-by-side difference doesn't.

## Results that changed a decision

- **React Compiler on time-counters (2026-12-16): turned off.** Compared off and on in the same
  run, three times: the compiler added 6.9 kB of JS and 36 to 44 ms to first paint (p < 0.01 each
  time), and no interaction got measurably faster; every one was already 160 ms or less. Worth
  trying again only on a screen with heavy re-renders, measured the same way.

- **Pokémon Decks scoring (2026-12-17): fixed.** The worst measured slowdown: about 2 s of blocking
  on load and on Find decks. A CPU profile put ~80% of `recommendDecks` in re-reading every Basic
  Pokémon's ability text once per attacker, and most of the rest in re-sorting every Trainer per
  role. Working those out once per pool (#194) took TBT from 2283 to 344 ms and Find decks from
  2416 to 288 ms (p < 0.01), with every recommended deck unchanged. Separately, the page re-scored
  the collection on every keystroke in the box (its memo was keyed on an object `useCatalog`
  rebuilds each render); the old "Edit collection" step used `fill()`, which sends no key events,
  so it always read 0. Typing it key by key showed 1288 ms per key, 48 ms after the fix (#195).

- **Profile page layout shift (2026-12-17): fixed.** The page rendered nothing while the sign-in
  check ran, so with no `<main>` to take the free height the footer sat right under the nav, then
  dropped to the bottom of the screen once the check said signed out: CLS 0.314 on the slow phone,
  the worst of any page. Keeping the `<main>` and the title in place during the check took it to
  0.000 (p < 0.01), with nothing else measurably slower (#196). This fixes the signed-out page only;
  the signed-in page's shifts as saved cards load are a separate cause ("Profile (signed in, 40
  cards)" measures them).

- **Signed-in profile layout shift (2026-12-18): fixed.** Signed in, each section drew its empty
  state while the three saved lists loaded, then the rows pushed everything under them down; a
  "Loading card details…" line then appeared above the filter pills and went again, and the footer
  dropped from the bottom of the screen to the end of the lists. CLS 0.752 on the slow phone.
  Drawing the lists once all three have arrived, keeping the footer below the screen meanwhile (and
  during the session check when a session is saved), and announcing the card-details load without
  drawing it took it to 0.007 (p < 0.01), with nothing else measurably slower (#201). The fixture
  has no card images, so the always-present thumbnail slot that keeps the text still when an image
  arrives isn't measured here.

## No external traffic (hard rule 1)

The browser can reach only the local server: every other host fails to resolve, so card images
from Scryfall and TCGdex never load, and Supabase is never called. The perf build points Supabase at
a closed local port; the signed-in scenarios seed a saved session in localStorage and answer that
address from `signedInProfile()` in `fixtures.mjs`, so signed-in pages are timed with no real
project behind them. `scripts/perf/build.mjs` never
runs `fetch-cards`; time-counters gets a generated catalog of the real one's size and shape instead
(`scripts/perf/fixtures.mjs`). `/api` answers 503, except `/api/recommend` in the results scenario,
which the browser answers itself from `recommenderResponse()` in the same file.

## Running it locally

```sh
pnpm build:perf            # dist-perf/
pnpm perf                  # report in .perf/report.md
PERF_SCENARIO='time counters' PERF_RUNS=11 pnpm perf --base ../other-checkout/dist-perf
```

`PERF_BUDGET_MIN` (20 in CI) stops starting new rounds after that many minutes, so a slow runner
still reports. `PERF_TRACE=1` saves a Chrome trace of the first head run per scenario (open it in the Performance
panel). The workflow uploads results, report and traces as the `perf-results` artifact.
