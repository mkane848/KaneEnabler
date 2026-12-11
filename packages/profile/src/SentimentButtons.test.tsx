import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SentimentButtons } from './SentimentButtons';

const labels = {
  like: 'Like it',
  unlike: 'Unlike it',
  dislike: 'Dislike it',
  undislike: 'Undislike it',
};

describe('SentimentButtons', () => {
  it('offers both actions and reports which was pressed', () => {
    const onToggle = vi.fn();
    render(<SentimentButtons value={null} onToggle={onToggle} labels={labels} groupLabel="Take" />);
    expect(screen.getByRole('group', { name: 'Take' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Like it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dislike it' }));
    expect(onToggle.mock.calls).toEqual([['like'], ['dislike']]);
  });

  it('marks and relabels the active side only', () => {
    render(<SentimentButtons value="like" onToggle={() => {}} labels={labels} />);
    const liked = screen.getByRole('button', { name: 'Unlike it' });
    expect(liked).toHaveAttribute('aria-pressed', 'true');
    expect(liked).toHaveClass('is-liked');
    const other = screen.getByRole('button', { name: 'Dislike it' });
    expect(other).toHaveAttribute('aria-pressed', 'false');
    expect(other).not.toHaveClass('is-disliked');
  });

  it('marks a dislike and keeps a caller class on the group', () => {
    render(
      <SentimentButtons value="dislike" onToggle={() => {}} labels={labels} className="extra" />,
    );
    expect(screen.getByRole('button', { name: 'Undislike it' })).toHaveClass('is-disliked');
    expect(screen.getByRole('group')).toHaveClass('mtg-sentiment', 'extra');
  });
});
