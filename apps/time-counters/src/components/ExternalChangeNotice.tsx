import { Toast } from '@mtg/ui';

interface ExternalChangeNoticeProps {
  change: 'updated' | 'reset';
  onDismiss: () => void;
}

/**
 * Explains a board that just changed with nobody touching it: another open
 * tab saved its game and this one adopted it (useGameState's cross-tab
 * sync). Shares UndoToast's look and spot (both are the shared Toast) — the two never show together,
 * since adopting a game closes the undo window and acting here clears this.
 *
 * No auto-dismiss, unlike UndoToast: that one offers an action with a
 * deadline, this one explains a change the player may not have watched
 * happen, and it already goes away on their next action.
 */
export default function ExternalChangeNotice({ change, onDismiss }: ExternalChangeNoticeProps) {
  return (
    <Toast onDismiss={onDismiss}>
      {change === 'reset'
        ? 'A new game was started in another tab'
        : 'This game was updated in another tab'}
    </Toast>
  );
}
