import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Toast } from '@mtg/ui';

/**
 * Tags a mutation as a profile write whose failure the user should be told
 * about. Opt-in rather than "every mutation", so an unrelated mutation that
 * reports its own error inline doesn't also raise a toast.
 */
export const PROFILE_WRITE_META = { profileWrite: true } as const;

const MESSAGE = 'Couldn’t save that change. Check your connection and try again.';

/**
 * Surfaces a failed profile write (a like, dislike, favourite or removal) as
 * an error toast. Before this, an optimistic update that failed was rolled
 * back silently: the button just snapped back with no explanation. Mount it
 * once, inside the app's `QueryClientProvider`.
 */
export function ProfileErrorToast() {
  const queryClient = useQueryClient();
  // The count doubles as the toast's resetKey, so a second failure while the
  // first is still showing restarts the auto-dismiss window.
  const [failures, setFailures] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    return queryClient.getMutationCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        event.action.type === 'error' &&
        event.mutation.meta?.profileWrite === true
      ) {
        setFailures((n) => n + 1);
        setVisible(true);
      }
    });
  }, [queryClient]);

  if (!visible) return null;
  return (
    <Toast
      tone="error"
      autoDismissMs={6000}
      resetKey={String(failures)}
      onDismiss={() => setVisible(false)}
    >
      {MESSAGE}
    </Toast>
  );
}
