import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import NewGameConfirmModal from './NewGameConfirmModal';

describe('NewGameConfirmModal', () => {
  it('confirms and closes via the danger button', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<NewGameConfirmModal onClose={onClose} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start new game' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalled();
  });

  it('cancels without confirming', () => {
    const onConfirm = vi.fn();
    render(<NewGameConfirmModal onClose={vi.fn()} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
