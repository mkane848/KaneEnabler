import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  GAMES,
  HOME_HREF,
  PLATFORM_NAME,
  toolsForGame,
  type PlatformGame,
  type PlatformTool,
  type ToolId,
} from './platform';

/** Which page the visitor is on: the platform home, the profile, or a tool. */
export type NavCurrent = 'home' | 'profile' | ToolId;

export interface NavBarProps {
  current?: NavCurrent;
  /** Sign-in state/menu — each app passes @mtg/profile's AccountMenu here. */
  accountSlot?: ReactNode;
  /** App-specific controls that belong in the bar, e.g. time-counters' theme toggle. */
  extraSlot?: ReactNode;
  className?: string;
}

/**
 * One game's tools: a disclosure menu on desktop, a headed section in the
 * mobile panel (NavBar.css switches between the two; the markup is shared).
 */
function GameMenu({
  game,
  tools,
  current,
  onNavigate,
}: {
  game: PlatformGame;
  tools: readonly PlatformTool[];
  current?: NavCurrent;
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const containsCurrent = tools.some((t) => t.id === current);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !ref.current?.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="mtg-navbar-group" ref={ref}>
      <button
        type="button"
        className={['mtg-navbar-group-toggle', containsCurrent && 'mtg-navbar-link-current']
          .filter(Boolean)
          .join(' ')}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        {game.navLabel}
        <span aria-hidden="true" className="mtg-navbar-caret">
          ▾
        </span>
      </button>
      <span className="mtg-navbar-group-label">{game.label}</span>
      <ul
        id={menuId}
        className={['mtg-navbar-menu', open && 'mtg-navbar-menu-open'].filter(Boolean).join(' ')}
      >
        {tools.map((tool) => (
          <li key={tool.id}>
            <a
              href={tool.href}
              className={['mtg-navbar-menu-link', tool.id === current && 'mtg-navbar-link-current']
                .filter(Boolean)
                .join(' ')}
              aria-current={tool.id === current ? 'page' : undefined}
              onClick={() => {
                setOpen(false);
                onNavigate();
              }}
            >
              <span className="mtg-navbar-menu-name">{tool.name}</span>
              <span className="mtg-navbar-menu-summary">{tool.summary}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The site chrome shared by every app: brand, Home, one menu per game (from
 * the platform registry in platform.ts, so no app keeps its own link list),
 * plus each app's account menu and extra controls. Styled through the --mtg-*
 * platform tokens, so it re-themes per app — and, for time-counters, per its
 * Doctor Who toggle — without per-app overrides. Ships its own layout CSS
 * (NavBar.css) because the menus and mobile panel aren't something each app
 * should reimplement.
 */
export function NavBar({ current, accountSlot, extraSlot, className }: NavBarProps) {
  const [open, setOpen] = useState(false);

  return (
    <header className={['mtg-navbar', className].filter(Boolean).join(' ')}>
      <div className="mtg-navbar-row">
        <a className="mtg-navbar-brand" href={HOME_HREF}>
          {PLATFORM_NAME}
        </a>

        <button
          type="button"
          className="mtg-navbar-toggle"
          aria-expanded={open}
          aria-controls="mtg-navbar-panel"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="mtg-navbar-toggle-bar" />
          <span className="mtg-navbar-toggle-bar" />
          <span className="mtg-navbar-toggle-bar" />
          <span className="mtg-navbar-visually-hidden">Menu</span>
        </button>

        <div
          id="mtg-navbar-panel"
          className={['mtg-navbar-panel', open && 'mtg-navbar-panel-open']
            .filter(Boolean)
            .join(' ')}
        >
          <nav className="mtg-navbar-links" aria-label="Tools">
            <a
              href={HOME_HREF}
              className={['mtg-navbar-link', current === 'home' && 'mtg-navbar-link-current']
                .filter(Boolean)
                .join(' ')}
              aria-current={current === 'home' ? 'page' : undefined}
              onClick={() => setOpen(false)}
            >
              Home
            </a>
            {/* A game with no tools yet gets no menu. */}
            {GAMES.map((game) => ({ game, tools: toolsForGame(game.id) }))
              .filter(({ tools }) => tools.length > 0)
              .map(({ game, tools }) => (
                <GameMenu
                  key={game.id}
                  game={game}
                  tools={tools}
                  current={current}
                  onNavigate={() => setOpen(false)}
                />
              ))}
          </nav>

          {extraSlot && <div className="mtg-navbar-extra">{extraSlot}</div>}
          {accountSlot && <div className="mtg-navbar-account">{accountSlot}</div>}
        </div>
      </div>
    </header>
  );
}
