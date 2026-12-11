import { ErrorFallback as SharedErrorFallback } from '@mtg/ui';
import { clearState } from '../utils/storage';

interface ErrorFallbackProps {
  error: Error;
  onRetry: () => void;
}

/**
 * Shown in place of the whole app when a render throws (see
 * docs/rules-audit.md item 17) — mid-game, with no other way back, so this
 * is the one screen in the app that can't assume useGameState is still
 * mounted. "Reset Game" clears the save directly rather than going through
 * the hook's own resetGame, and reloads so a fresh mount picks up the
 * (now-empty) state cleanly.
 */
export default function ErrorFallback({ error, onRetry }: ErrorFallbackProps) {
  return (
    <SharedErrorFallback
      error={error}
      onRetry={onRetry}
      actions={
        <button
          type="button"
          className="mtg-btn mtg-btn-danger"
          onClick={() => {
            clearState();
            window.location.reload();
          }}
        >
          Reset game
        </button>
      }
    >
      The tracker hit an unexpected error and couldn't continue. Your last save is still on this
      device — try again first, or reset the game if that keeps happening.
    </SharedErrorFallback>
  );
}
