import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { CardList } from './CardList';

it('defers row creation until a list is expanded', async () => {
  const rows = vi.fn(() => <p>Rows</p>);
  render(<CardList title="Full list">{rows}</CardList>);
  expect(rows).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Full list'));
  expect(await screen.findByText('Rows')).toBeVisible();
});
