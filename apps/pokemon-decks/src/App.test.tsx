/**
 * The whole app through its real router, with fetch serving the committed
 * snapshot from disk — so these exercise the same data path as production.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { APP_TEST, renderAt, requested, serveSnapshotEachTest } from './test/renderApp';

serveSnapshotEachTest();

describe('collection → decks', APP_TEST, () => {
  it('reads a pasted list and ranks the deck it was built for first', async () => {
    await renderAt('/?format=standard');
    const box = await screen.findByLabelText('Your cards');
    fireEvent.change(box, {
      target: { value: '3 Gastly POR 48\n2 Haunter\n2 Gengar ex TEF 104\n3 Not A Real Card' },
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find decks' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Find decks' }));

    const first = (await screen.findAllByRole('article'))[0]!; // findAll throws if there are none
    expect(within(first).getByRole('heading', { level: 3 })).toHaveTextContent('Gengar ex');
    // The attacker's art, lazy-loaded from TCGdex's image CDN.
    const art = first.querySelector('img.deck-art');
    expect(art?.getAttribute('src')).toMatch(/^https:\/\/assets\.tcgdex\.net\/en\/.+\/low\.webp$/);
    expect(art).toHaveAttribute('loading', 'lazy');
    expect(screen.getByText(/1 line not recognised/)).toBeInTheDocument();
    const trigger = first.querySelector('h3 button')!;
    expect(document.querySelector('.print-preview')).toBeNull();
    fireEvent.focus(trigger);
    await waitFor(() =>
      expect(document.querySelector('.print-preview img')).toHaveAttribute(
        'src',
        art?.getAttribute('src'),
      ),
    );
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Gengar ex');
    expect(document.querySelector('.print-preview')).toBeNull();
    expect(within(dialog).getByText(/TCGdex source/)).toHaveAttribute(
      'href',
      expect.stringContaining('/tree/'),
    );
    expect(dialog).toHaveTextContent('Retreat cost');
    expect(dialog).toHaveTextContent(/Recommended · TEF \d+ · \d+× Main line/);
    const original = trigger.getAttribute('aria-label');
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'sv05-104' } });
    expect(within(dialog).getByText(/on Limitless/)).toHaveAttribute(
      'href',
      'https://limitlesstcg.com/cards/TEF/104',
    );
    expect(trigger).toHaveAttribute('aria-label', original);
    fireEvent.click(within(dialog).getByText('Done'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem('pokemon-decks:collection:v1')).toMatch(/Gastly/);
    fireEvent.change(box, { target: { value: '1 Iono' } });
    expect(first).toBeInTheDocument();
    expect(localStorage.getItem('pokemon-decks:collection:v1')).toMatch(/Gastly/);
    fireEvent.click(screen.getByRole('button', { name: 'Find decks' }));
    expect(first).not.toBeInTheDocument();
  });

  it('fetches only the series the format needs, and only from its own data folder', async () => {
    await renderAt('/?format=standard');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find decks' })).toBeEnabled());
    expect(requested.map((u) => u.replace(/^.*\/data\//, '')).sort()).toEqual([
      'index.json',
      'series/me.json',
      'series/sv.json',
    ]);
    expect(requested.every((u) => u.startsWith('/data/'))).toBe(true);
  });
});

describe('build around a Pokémon', APP_TEST, () => {
  it('marks the current mode tab for assistive tech, and the format pill as pressed', async () => {
    await renderAt('/build?format=glc');
    const mode = screen.getByRole('navigation', { name: 'Mode' });
    expect(within(mode).getByRole('link', { name: /Build around/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(mode).getByRole('link', { name: /From my collection/ })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.getByRole('button', { name: /Gym Leader/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('builds a legal Gym Leader Challenge list from a searched attacker', async () => {
    await renderAt('/build?format=glc');
    const input = await screen.findByLabelText('Main attacker');
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: 'feraligatr' } });
    const options = await screen.findAllByRole('button', { name: /Feraligatr/ });
    fireEvent.click(options[0]!); // findAll throws if there are none

    const deck = await screen.findByRole('article');
    expect(within(deck).getByRole('heading', { level: 3 })).toHaveTextContent('Feraligatr');
    expect(deck.querySelector('.deck-violations')).toBeNull();
  });

  it('says when nothing by that name can attack in the format', async () => {
    await renderAt('/build?format=standard');
    const input = await screen.findByLabelText('Main attacker');
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: 'zzzz' } });
    expect(await screen.findByText('No attacker by that name in this format.')).toBeInTheDocument();
  });
});
