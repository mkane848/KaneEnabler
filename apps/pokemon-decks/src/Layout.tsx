import { useState } from 'react';
import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { NavBar, SiteFooter } from '@mtg/ui';
import { AccountMenu } from '@mtg/profile';
import { AboutDialog } from './components/AboutDialog';
import { DEFAULT_SEARCH } from './lib/search';

export default function Layout() {
  const { pathname } = useLocation();
  const building = pathname.endsWith('/build');
  const [aboutOpen, setAboutOpen] = useState(false);
  return (
    <div className="mtg-page">
      <NavBar current="pokemon-decks" accountSlot={<AccountMenu />} />
      <main className="mtg-page-main">
        <header className="app-header">
          <h1 className="mtg-page-title" tabIndex={-1}>
            Pokémon deck builder
          </h1>
          <p className="mtg-page-subtitle">
            Find the decks hiding in your collection, or build around one Pokémon.
          </p>
          <nav className="mtg-tabs mode-tabs" aria-label="Mode">
            <Link
              to="/"
              search={(prev) => ({ format: prev.format ?? DEFAULT_SEARCH.format })}
              aria-current={building ? undefined : 'page'}
            >
              From my collection
            </Link>
            <Link
              to="/build"
              search={(prev) => ({ format: prev.format ?? DEFAULT_SEARCH.format })}
              aria-current={building ? 'page' : undefined}
            >
              Build around a Pokémon
            </Link>
          </nav>
        </header>
        <Outlet />
      </main>
      <SiteFooter
        about={
          <button type="button" className="mtg-footer-link" onClick={() => setAboutOpen(true)}>
            About the Pokémon Deck Builder
          </button>
        }
        version={__APP_VERSION__}
        attribution={
          <p>
            {import.meta.env.HAS_TOURNAMENTS && 'Tournament data from Limitless. '}
            Card data from TCGdex (tcgdex.dev). An unofficial fan tool, not affiliated with or
            endorsed by The Pokémon Company or Nintendo.
          </p>
        }
      >
        <p>Decks are a heuristic starting point, not a tested or meta-aware list.</p>
      </SiteFooter>
      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}
    </div>
  );
}
