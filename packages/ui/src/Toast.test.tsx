import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toast } from './Toast';

describe('Toast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('announces as a status by default and an alert for errors', () => {
    const { rerender } = render(<Toast onDismiss={() => {}}>Saved</Toast>);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    rerender(
      <Toast tone="error" onDismiss={() => {}}>
        Failed
      </Toast>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Failed');
  });

  it('runs the action and the dismiss button', () => {
    const onClick = vi.fn();
    const onDismiss = vi.fn();
    render(
      <Toast action={{ label: 'Undo', onClick }} onDismiss={onDismiss}>
        Removed
      </Toast>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('stays up when no auto-dismiss is given', () => {
    const onDismiss = vi.fn();
    render(<Toast onDismiss={onDismiss}>Hi</Toast>);
    vi.advanceTimersByTime(60_000);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('auto-dismisses, restarts on a new resetKey, and pauses while hovered', () => {
    const onDismiss = vi.fn();
    const { rerender } = render(
      <Toast autoDismissMs={1000} resetKey="a" onDismiss={onDismiss}>
        x
      </Toast>,
    );
    vi.advanceTimersByTime(900);
    rerender(
      <Toast autoDismissMs={1000} resetKey="b" onDismiss={onDismiss}>
        x
      </Toast>,
    );
    vi.advanceTimersByTime(900);
    expect(onDismiss).not.toHaveBeenCalled();

    const toast = screen.getByRole('status');
    fireEvent.mouseEnter(toast);
    vi.advanceTimersByTime(5000);
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.mouseLeave(toast);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('also pauses while keyboard focus is inside', () => {
    const onDismiss = vi.fn();
    render(
      <Toast autoDismissMs={1000} onDismiss={onDismiss}>
        x
      </Toast>,
    );
    const toast = screen.getByRole('status');
    fireEvent.focus(toast);
    vi.advanceTimersByTime(5000);
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.blur(toast);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
