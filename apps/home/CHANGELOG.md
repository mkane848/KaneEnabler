# Changelog

All notable changes to this project are documented in this file. The format
is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- Remove on the profile page is easier to tap: the area that responds is now 44px tall, while the button itself looks the same.
- Saved cards further down the profile page no longer move as card details load: a card's name keeps to one line (a name too long for it ends in "…" and shows whole on hover), and the Commander label now sits beside Remove instead of beside the name.
- Signed in, the profile page no longer jumps as your saved cards and combos load: it draws them all at once when they've arrived, keeps the footer below the screen until then, and holds each card's image space while card details load.
- The profile page no longer jumps as it loads: its title and frame are drawn while your sign-in is checked, so the footer stays at the bottom of the screen instead of dropping down once the check finishes.

### Changed

- Pages paint sooner on a slow phone: the sign-in library (Supabase) now downloads alongside the page instead of holding up its first paint.
- A failed like, dislike or removal now shows an error toast instead of the control silently reverting.
- The profile page's filter pills and the "favourite jank card" toggle use the shared platform pill: the selected one now has a soft accent fill as well as the accent outline.
- The sign-in box's title uses the shared platform heading, a touch smaller than before.

## [0.5.1] - 2026-12-10

### Changed

- The "Something went wrong" screen now uses the shared platform error screen, so its Try again button is themed like the other tools'.
- On the profile page, Sign in is now a real button, Remove is an outlined danger button with a larger click target, and the note field uses the platform input style (a slightly lighter fill).
- The "Commander" label on profile cards uses the shared platform badge.
- Section headings on the landing and profile pages share one platform heading style (sizes now 1.25rem; the profile ones were 1.3rem).
### Fixed

- Loading, empty and error lines on the profile page now share the platform status style, and errors are announced to screen readers.

## [0.5.0] - 2026-11-30

### Added

- **Your Pokémon cards on the profile page.** Pokémon you've liked or disliked in the Pokémon Deck
  Builder are listed by name, each with a Remove button.

### Changed

- **The landing page is grouped by game**, Magic: The Gathering and Pokémon TCG, with the tool list
  shared with the nav so names and links can't drift.
- **Navigation grouped by game.** The nav bar now reads Home · Magic · Pokémon, each game opening a
  menu of its tools (headed sections in the mobile menu), and every tool uses one name everywhere:
  Commander Recommender, Time Counters, Pokémon Deck Builder.
- **Profile from anywhere.** Signed in, the account menu now links to your profile in every tool
  (the email shows as its tooltip); previously only the home page's nav reached it.
- The footer credits both games' card-data sources and shows the version.

### Fixed

- **Opening or refreshing `/profile` directly no longer 404s.** The platform site now rewrites each
  tool's client-side routes to its own page (`render.yaml` routes).

## [0.4.0] - 2026-11-27

### Added

- **The Pokémon Deck Builder joins the platform.** A new tool card on the landing page and a
  "Pokémon Decks" link in the nav lead to `/pokemon/`. The landing page now says "Trading card game
  tools" rather than "Magic: The Gathering tools", and the page title and description follow.

## [0.3.3] - 2026-11-24

### Fixed

- **A saved note re-syncs when it changes elsewhere.** The profile card row's note field
  initialised once and ignored later server updates, so a note edited in another tab or refetched
  stayed stale until the row remounted. It now follows the stored value unless you are actively
  typing, in which case your draft is kept.
- **A late session check can no longer overwrite a newer sign-in.** If the initial `getSession()`
  call resolved after an auth event, it could replace the current user with a stale one. The stale
  result is now ignored.

## [0.3.2] - 2026-11-24

### Fixed

- **The sign-up confirmation screen is no longer a dead end.** It now offers "Back to sign in", and
  the sign-in/sign-up switch is disabled while a request is in flight so a late error can't land
  under the wrong title.

## [0.3.1] - 2026-09-25

### Fixed

- **Sign-in errors are readable.** The sign-in dialog printed errors in the dark red used for
  button fills, about 1.5:1 against the dialog. They now use the lighter red meant for text.
- **The sign-in button matches the site's other primary buttons.** It rested dim and brightened on
  hover, the reverse of every other primary button; it now uses the shared `.mtg-btn-primary`.
- **One modal backdrop across the site.** The three apps each dimmed the page behind a dialog in a
  different colour (brown, navy and black). They now share one platform colour.

## [0.3.0] - 2026-09-03

### Added

- **The profile page now covers all seven of the lists it promised** — favourite jank cards,
  favourite commanders and disliked commanders were missing (finding F2 in `docs/KimiAudit.md`).
  They arrive as a filter over the two card sections ("Everything / Commanders / Jank") rather than
  as seven stacked lists, because the sets overlap: a liked, jank-tagged commander belongs to three
  of them at once and would otherwise have been rendered three times on one page. Each chip carries
  a count, so "how many commanders have I liked?" is answerable at a glance.

### Changed

- **This page now looks like the tools it links to.** It had a violet palette of its own, which made
  the landing page read as a different product from the two apps it introduces; it now wears the
  shared platform theme (`@mtg/ui`'s new `theme.css`) along with the shared page frame and footer.

## [0.2.1] - 2026-08-21

### Fixed

- **A favourited combo's stored permalink could render with any URL scheme,**
  including `javascript:`. `combo_preferences.snapshot` is jsonb with no
  server-side content validation (RLS only enforces row ownership), so a
  user could write anything there directly via the Supabase client. The
  `/profile` page now only ever renders the link when its scheme is
  `https:`. RLS still limits the practical impact to a user's own signed-in
  browser.
- **The sign-in menu could get stuck loading forever after a network hiccup**
  — `@mtg/profile`'s `useAuth` had no `.catch` on its initial session check,
  so a rejected `getSession()` call left the account menu (and the whole
  `/profile` route, which gates its render on the same `loading` flag)
  hidden instead of degrading to signed-out.

## [0.2.0] - 2026-08-18

### Added

- **A profile page (`/profile`)** listing everything you've liked, disliked, and tagged in the
  Commander recommender: liked/disliked cards (with a commander badge and an editable note — the
  note field always existed, but nothing let you write one before this), the jank tag, and
  favourited/hated combos rendered from their stored snapshot. Sign in from anywhere on the
  platform to see it; the "Profile" link only shows up once signed in.
- **A consistent NavBar shared with the recommender and time-counters** (`@mtg/ui`'s new `NavBar`)
  — real links between all three tools for the first time (previously this page's tool cards were
  the only way in; there was no way back or across from inside either tool). Replaces the old
  brand-plus-sign-in header.

### Changed

- The sign-in menu (`AccountMenu`/`AuthDialog`) now comes from `@mtg/profile` instead of this
  app's own copy — one implementation shared with the other two tools instead of three
  hand-maintained ones. No behavior change.

## [0.1.0] - 2026-08-18

### Added

- Initial platform landing page: a shared front door listing both tools
  (commander recommender, time-counters) as cards, plus a shared sign-in
  menu backed by the same Supabase project as the recommender's own account
  menu — one account works across both.
