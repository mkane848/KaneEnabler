import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROFILE_WRITE_META, ProfileErrorToast } from './ProfileErrorToast';

function setup() {
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <ProfileErrorToast />
    </QueryClientProvider>,
  );
  return queryClient;
}

async function runFailing(queryClient: QueryClient, meta?: Record<string, unknown>) {
  const mutation = queryClient.getMutationCache().build(queryClient, {
    mutationFn: () => Promise.reject(new Error('boom')),
    meta,
    retry: false,
  });
  await act(async () => {
    await mutation.execute(undefined).catch(() => undefined);
  });
}

afterEach(() => vi.useRealTimers());

describe('ProfileErrorToast', () => {
  it('renders nothing until a profile write fails', () => {
    setup();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('announces a failed profile write and can be dismissed', async () => {
    const queryClient = setup();
    await runFailing(queryClient, PROFILE_WRITE_META);
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t save that change');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ignores a failing mutation that is not tagged as a profile write', async () => {
    const queryClient = setup();
    await runFailing(queryClient);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('dismisses itself after the auto-dismiss window', async () => {
    vi.useFakeTimers();
    const queryClient = setup();
    await runFailing(queryClient, PROFILE_WRITE_META);
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
