import { Outlet, useLocation } from '@tanstack/react-router';
import { NavBar, SiteFooter } from '@mtg/ui';
import { AccountMenu } from '@mtg/profile';

/**
 * The site chrome every route in this app renders inside. The tool links come
 * from the shared NavBar; the profile is reached through AccountMenu, the
 * same way it is from every other tool.
 */
export default function RootLayout() {
  const { pathname } = useLocation();

  return (
    <div className="mtg-page">
      <NavBar
        current={pathname === '/profile' ? 'profile' : 'home'}
        accountSlot={<AccountMenu />}
      />
      <Outlet />
      {/* The platform spans two games, so its own pages credit both sources. */}
      <SiteFooter
        attribution={
          <>
            <p>Magic card data via Scryfall. Magic: The Gathering is © Wizards of the Coast.</p>
            <p>
              Pokémon card data from TCGdex. An unofficial fan site, not affiliated with or endorsed
              by The Pokémon Company or Nintendo.
            </p>
          </>
        }
        version={__APP_VERSION__}
      />
    </div>
  );
}
