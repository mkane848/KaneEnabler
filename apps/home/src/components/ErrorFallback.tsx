import { ErrorFallback as SharedErrorFallback } from '@mtg/ui';

export default function ErrorFallback({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return <SharedErrorFallback error={error} onRetry={onRetry} />;
}
