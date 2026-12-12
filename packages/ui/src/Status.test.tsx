import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Status } from './Status';

describe('Status', () => {
  it('announces errors as alerts', () => {
    render(<Status kind="error">Nope</Status>);
    expect(screen.getByRole('alert')).toHaveTextContent('Nope');
  });

  it('announces pending work politely, as a status', () => {
    render(<Status kind="pending">Loading…</Status>);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it('leaves empty results out of the live regions', () => {
    render(<Status kind="empty">Nothing here.</Status>);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Nothing here.')).toHaveClass('mtg-status', 'mtg-status-empty');
  });

  it('keeps a caller class alongside the shared ones', () => {
    render(
      <Status kind="empty" className="extra">
        x
      </Status>,
    );
    expect(screen.getByText('x')).toHaveClass('mtg-status', 'extra');
  });
});
