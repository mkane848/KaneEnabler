import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSlowAfter } from './useSlowAfter';

describe('useSlowAfter', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('turns true only after the delay while active', () => {
    const { result } = renderHook(() => useSlowAfter(true, 4000));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(3999));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it('resets when activity stops, so the next request starts fresh', () => {
    const { result, rerender } = renderHook(({ active }) => useSlowAfter(active, 4000), {
      initialProps: { active: true },
    });
    act(() => vi.advanceTimersByTime(4000));
    expect(result.current).toBe(true);

    rerender({ active: false });
    expect(result.current).toBe(false);

    rerender({ active: true });
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(4000));
    expect(result.current).toBe(true);
  });
});
