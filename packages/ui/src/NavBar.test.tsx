import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NavBar } from './NavBar';
import { GAMES, TOOLS } from './platform';

describe('NavBar', () => {
  it('links the brand and Home to the platform root', () => {
    render(<NavBar />);
    expect(screen.getByRole('link', { name: 'KaneEnabler' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  });

  it('lists every registered tool, under its game', () => {
    render(<NavBar />);
    for (const game of GAMES) {
      expect(screen.getByRole('button', { name: new RegExp(game.navLabel) })).toBeInTheDocument();
    }
    for (const tool of TOOLS) {
      expect(screen.getByRole('link', { name: new RegExp(tool.name) })).toHaveAttribute(
        'href',
        tool.href,
      );
    }
  });

  it('marks the current tool and its game', () => {
    render(<NavBar current="pokemon-decks" />);
    expect(screen.getByRole('link', { name: /Pokémon Deck Builder/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: /Commander Recommender/ })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByRole('button', { name: /Pokémon/ })).toHaveClass('mtg-navbar-link-current');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('marks Home on the home page', () => {
    render(<NavBar current="home" />);
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  });

  it('opens a game menu, and closes it on Escape or an outside click', () => {
    render(<NavBar />);
    const magic = screen.getByRole('button', { name: /Magic/ });
    expect(magic).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(magic);
    expect(magic).toHaveAttribute('aria-expanded', 'true');
    const menu = document.getElementById(magic.getAttribute('aria-controls')!); // set on every toggle
    expect(menu).toHaveClass('mtg-navbar-menu-open');
    expect(within(menu!).getAllByRole('link')).toHaveLength(
      TOOLS.filter((t) => t.game === 'mtg').length,
    );

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(magic).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(magic);
    fireEvent.mouseDown(document.body);
    expect(magic).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders accountSlot and extraSlot content', () => {
    render(<NavBar accountSlot={<span>Sign in</span>} extraSlot={<span>Theme</span>} />);
    expect(screen.getByText('Sign in')).toBeInTheDocument();
    expect(screen.getByText('Theme')).toBeInTheDocument();
  });

  it('toggles the mobile panel, and closes it when a tool is chosen', () => {
    render(<NavBar />);
    const toggle = screen.getByRole('button', { name: 'Menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('link', { name: /Time Counters/ }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('link', { name: 'Home' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
