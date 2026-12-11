import { ErrorFallback as SharedErrorFallback } from '@mtg/ui';

export default function ErrorFallback({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <SharedErrorFallback error={error} onRetry={onRetry}>
      The deck builder hit an unexpected error and couldn't continue. Your saved collection is still
      on this device, so it's safe to try again.
    </SharedErrorFallback>
  );
}
