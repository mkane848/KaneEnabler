# UI checks

`.github/workflows/ui.yml` checks that each page works and looks right, on every PR that touches
`apps/`, `packages/`, the lockfile, `scripts/perf/` or `tests/ui/`, and on every push to `main`.
Unlike the [performance tests](./performance.md), it fails the PR when a check fails.

## What it does

Playwright opens the combined static site, built by `pnpm build:perf` (no server, no outside
request: hard rule 1), on two screens: `phone` (412 × 823, the performance tests' slow phone without
the slowdown) and `desktop` (1280 × 800). For each page it:

- **Works:** clicks through the page's main actions and checks what they should change, using the
  same fixtures as the performance tests (`scripts/perf/fixtures.mjs`, `scripts/perf/fakes.mjs`):
  a signed-in profile from a stand-in Supabase, a generated recommender reply, saved games and
  collections.
- **Looks right:** compares screenshots with the committed ones in `tests/ui/__screenshots__/` and
  fails on any difference larger than 0.1% of the pixels. It also fails when the page is wider than
  the screen, or when the page throws or logs an error.

Outside hosts are unreachable, so web fonts fall back to the runner's own fonts in the screenshots,
and card images come from a plain stand-in picture (`tests/ui/test.mjs`).

## When a check fails

The run's `ui-report` artifact holds Playwright's HTML report: each failed screenshot next to the
committed one and a picture of the difference, and a trace of each failed check.

- **The change is a bug:** fix it and push.
- **The page is meant to look different now:** add the `update-screenshots` label to the PR. The
  update job remakes the screenshots that changed on the same kind of runner, commits them to the
  PR's branch, starts CI on that commit and takes the label off. The new screenshots are in the
  PR's diff, so the change is reviewed as pictures.

Screenshots are made only on CI's Linux runner, because fonts and anti-aliasing differ between
machines. A screenshot made on a laptop won't match.

## Running it locally

`pnpm build:perf && pnpm ui:check`. Add `--project phone` for one screen, or `-g "profile"` for
matching checks. Local runs check behaviour the same way; screenshot comparisons will fail unless the
machine renders exactly like the runner.
