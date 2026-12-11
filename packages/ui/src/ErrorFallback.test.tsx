import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorFallback } from './ErrorFallback';

describe('ErrorFallback', () => {
  it('announces the failure and shows the error message', () => {
    render(<ErrorFallback error={new Error('boom')} onRetry={() => {}} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
    expect(screen.getByText('boom')).toBeInTheDocument();
  });

  it('calls onRetry from the primary button', () => {
    const onRetry = vi.fn();
    render(<ErrorFallback error={new Error('x')} onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('replaces the default copy and appends app-specific actions', () => {
    render(
      <ErrorFallback
        error={new Error('x')}
        onRetry={() => {}}
        actions={<button type="button">Reset game</button>}
      >
        Your last save is safe.
      </ErrorFallback>,
    );
    expect(screen.getByText('Your last save is safe.')).toBeInTheDocument();
    expect(screen.queryByText(/unexpected error/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset game' })).toBeInTheDocument();
  });
});
