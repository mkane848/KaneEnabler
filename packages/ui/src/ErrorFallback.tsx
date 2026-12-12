import type { ReactNode } from 'react';

export interface ErrorFallbackProps {
  error: Error;
  /** Re-attempts rendering — wire to the `reset` that `ErrorBoundary` or the router passes its fallback. */
  onRetry: () => void;
  /** App-specific reassurance under the title: what is and isn't lost. Defaults to a generic line. */
  children?: ReactNode;
  /** Extra escape hatches beside "Try again" (reload, clear a save). Use `mtg-btn` classes. */
  actions?: ReactNode;
}

/**
 * The recovery screen for a crashed render, shared so every app fails the
 * same way. It owns layout, type and the retry button; what differs per app
 * is only what the user can safely do next, so that arrives as `children`
 * (the copy) and `actions` (the extra buttons) rather than as markup forks.
 * Pair with `ErrorBoundary`, whose `fallback` render prop it is meant for.
 */
export function ErrorFallback({ error, onRetry, children, actions }: ErrorFallbackProps) {
  return (
    <div className="mtg-error" role="alert">
      <div className="mtg-card mtg-card-raised mtg-card-pad-lg mtg-error-box">
        <h1 className="mtg-error-title">Something went wrong</h1>
        <p className="mtg-error-body">
          {children ?? "The app hit an unexpected error and couldn't continue."}
        </p>
        <p className="mtg-error-detail">{error.message}</p>
        <div className="mtg-error-actions">
          <button type="button" className="mtg-btn mtg-btn-primary" onClick={onRetry}>
            Try again
          </button>
          {actions}
        </div>
      </div>
    </div>
  );
}
