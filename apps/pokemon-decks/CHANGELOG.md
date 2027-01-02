# Changelog

All notable changes to this project are documented in this file. The format
is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added (0.13.0, 2027-01-02)

- Compare different printings side by side. Spacing alone no longer makes equivalent gameplay text count as a mismatch.

### Added (0.12.0, 2027-01-02)

- See recommended quantities and deck roles in card details and open supported printings on Limitless.

### Changed (0.11.0, 2027-01-02)

- Keep typing independent of deck rendering and defer list rows until you expand them.

### Added (0.10.0, 2027-01-02)

- Compare Standard Trainer counts with dated tournament samples from Limitless.

### Added (0.9.0, 2027-01-02)

- Separate verified copies, uncertain printings and missing cards while preserving the name-based ranking estimate.

### Added (0.8.0, 2027-01-02)

- Card details show printed weakness and resistance when available in the catalog.

### Added (0.7.0, 2027-01-02)

- Check which pasted lines match a specific printing, match a name or need a corrected set number.

### Added (0.6.0, 2027-01-02)

- Hover or focus a card to preview its artwork. Tap to inspect it and open the image or catalog source.

### Added (0.5.0, 2027-01-02)

- Inspect a recommended card’s set, number, rules and other loaded printings from either mode.

### Changed

- Pages paint sooner on a slow phone: the sign-in library (Supabase) now downloads alongside the page instead of holding up its first paint.
- Finding decks from a collection is about eight times faster (more in Expanded, GLC and Unlimited), so the page no longer freezes while it scores. The recommended decks are the same.
- The "Format" heading above the format buttons now looks like the other field labels.
- The "Your cards" and "Main attacker" fields use the shared platform field, so each label is tied to its box and the paste instructions are read out with it by screen readers. The sign-in box's email and password fields use it too.
- A failed like/dislike now shows an error toast instead of the button silently reverting.
- The Format picker uses the shared platform pill (selected: accent outline and soft fill, not a solid button), and the mode tabs mark the current page for screen readers.
- The labels in a deck's full list use the shared platform label style, in a brighter muted color.

### Fixed

- A deck now runs every Energy type its main attack needs, split by the attack's cost. It used to get one type only, so 63 Standard attackers, Dragapult ex among them, couldn't use their best attack. Partner attackers and support Pokémon follow the deck's types, and the deck title shows a label for each. Every other deck is unchanged.
- A Pokémon with no picture keeps an empty card-shaped space where the picture would be, in the main attacker list and at the top of a deck, so its name lines up with the others'. The same space stays if a picture fails to load, instead of the text moving over.
- Typing in "Your cards" no longer freezes the page after every key: the collection was re-scored on each keystroke, not only on Find decks.

## [0.4.2] - 2026-12-10

### Changed

- The "Something went wrong" screen now uses the shared platform error screen, with a centred card and a note that your saved collection is still on this device.
- The energy-type label beside a deck title uses the shared platform badge (a pill, upper-case).
- Deck and About headings share the platform heading style (1.25rem, weight 600; they were 1.2 and 1.3rem).

### Fixed

- Card-data load errors were drawn in cream text, not red; they now use the platform error colour and are announced to screen readers. Loading and empty lines share the same status style.

## [0.4.1] - 2026-12-04

### Fixed

- **The monthly data refresh no longer finds a change that isn't there.** The snapshot recorded
  TCGdex's commit time as git printed it, and git versions disagree on UTC ("+00:00" locally, "Z"
  on GitHub's runners). So the 2026-12-03 run saw a "change" for the same commit and tried to open
  a PR for it. The time is now built from the commit's Unix timestamp, identical everywhere, and
  the vendored snapshot carries that form.

## [0.4.0] - 2026-11-30

### Added

- **Partner attackers for lists short on Pokémon.** A deck built around a lone Basic attacker was
  four copies of it plus a few support Pokémon — 7 in all — and ran 15 basic Energy to fill the
  gap. Below 12 Pokémon (outside Gym Leader Challenge), a list now adds up to two more Basic
  attackers of its Energy type, 2–4 copies each: ones whose best attack the deck's Energy pays for,
  in no more Energy than the main attack, owned ones first, then the hardest hitters. They show in
  their own Partner attackers section. Standard Raging Bolt ex went from 7 Pokémon / 15 Energy to
  13 / 10 (Rotom ex, Tapu Koko ex); Mega Lucario ex adds two Throh.

## [0.3.2] - 2026-11-30

### Changed

- **Built decks land closer to a real list's shape.** Trainer slots left after each role's target
  now go round-robin across draw, Pokémon search, recovery, switching and Energy search — at most
  four more copies per role, staples first — then to a playset of the Items the list already runs,
  instead of all going to Pokémon search. Basic Energy is sized from the main attack's cost (8 to
  14; 12 to 16 in Gym Leader Challenge) and Trainers stop at 38. Expanded Iron Hands ex went from
  ~27 Pokémon-search cards and 10 Energy to 12 and 13; Standard Mega Lucario ex from 23 Fighting
  Energy to 12.

## [0.3.1] - 2026-11-30

### Fixed

- **Card text no longer carries TCGdex's HTML.** 67 ability and attack texts in the 30th
  Celebration, 30th Classic Collection, Delta Reign and MEP promo sets held `<p>`, `<em>` and
  energy-symbol `<span>` markup; the snapshot builder now converts it to plain text, writing a type
  symbol as its word ("Lightning Energy"), the way those sets spell it everywhere else. No card's
  roles or ability types change.

## [0.3.0] - 2026-11-30

### Added

- **An About dialog**, opened from the footer beside the version: what the tool does, its data
  sources, and links to the source and changelog.
- **Like or dislike a deck's Pokémon** (#100), signed in. The ♥ and ✕ beside each deck save the
  attacker by name — every print counts as the same card — to your profile, shared with the other
  tools' sign-in. Decks built around a Pokémon you disliked are hidden from your collection results,
  with a Show toggle; nothing is re-scored. Signed out, the buttons don't appear. The About dialog
  says what signing in stores.
- **Support Pokémon in Standard, Expanded and Unlimited decks** (#101). Lists used to be the
  attacker's evolution line plus Trainers and Energy; they now also run up to five single copies of
  Basic Pokémon whose abilities draw, search or attach Energy (Fezandipiti ex in Standard; Crobat V,
  Dedenne GX and Jirachi-EX in Expanded), owned ones first. Abilities that need a named partner in
  play, work only from the Active Spot, end your turn, or power only the Pokémon itself are left
  out, as is one tied to an Energy type the deck doesn't run, and a second Radiant Pokémon.

### Changed

- **"Whenever you attach an Energy card" no longer counts as Energy acceleration.** That wording
  (Blissey V) is the ordinary once-a-turn attachment triggering something else.
- **Navigation grouped by game.** The nav bar now reads Home · Magic · Pokémon, each game opening a
  menu of its tools (headed sections in the mobile menu), and every tool uses one name everywhere:
  Commander Recommender, Time Counters, Pokémon Deck Builder.
- **Profile from anywhere.** Signed in, the account menu now links to your profile in every tool
  (the email shows as its tooltip); previously only the home page's nav reached it.

## [0.2.0] - 2026-11-28

### Added

- **Card art.** Each suggested deck shows its main attacker's card, and the "Build around a
  Pokémon" search shows a thumbnail beside each result. Images load straight from TCGdex's image
  service, only for cards on screen — the same way the Magic tools show Scryfall's — and a card
  without an image simply shows its text as before.

## [0.1.0] - 2026-11-27

### Added

- **Decks from your collection.** Paste a Pokémon TCG Live export or a plain card list and get the
  decks you can build toward, ranked by how much of each you already own. Each deck shows its
  evolution line, Energy type, a score breakdown, the full 60-card list and the cards still to
  find, and copies out as a list the app reads straight back in.
- **Build around a Pokémon.** Search for a main attacker and get a 60-card list around it. A saved
  collection steers the build toward cards you already own.
- **Four formats.** Standard, Expanded, Gym Leader Challenge and Unlimited. Every list is checked
  against `@ptcg/rules` (deck size, copy limits, ACE SPEC/Radiant/Prism Star limits, GLC's
  singleton, single-type and Rule Box rules, format legality).
- Card data is a committed snapshot of TCGdex's card database, refreshed monthly by a workflow that
  opens a PR. The app never contacts TCGdex or any other card service while you use it.
