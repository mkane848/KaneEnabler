import { Toast } from '@mtg/ui';

const AUTO_DISMISS_MS = 6000;

interface UndoToastProps {
  /** Uniquely identifies which removal this toast is for — see `resetKey` below for why this can't just be cardName. */
  instanceId: string;
  cardName: string;
  onUndo: () => void;
  onDismiss: () => void;
}

/**
 * A brief, dismissible prompt after removing a tracked card — the trigger
 * for removal is a ~20px × button, easy to fat-finger, and there's no other
 * way back once a card is gone. Auto-dismisses so it doesn't linger as
 * clutter once the window to undo has meaningfully passed.
 */
export default function UndoToast({ instanceId, cardName, onUndo, onDismiss }: UndoToastProps) {
  return (
    <Toast
      action={{ label: 'Undo', onClick: onUndo }}
      onDismiss={onDismiss}
      autoDismissMs={AUTO_DISMISS_MS}
      // Keyed on instanceId, not cardName: removing two copies of the
      // same-named card (a common case — two Suspended copies of a spell,
      // two same-named tokens) within one undo window must restart the
      // timer for the second removal, not let the first one's still-running
      // timer cut the second toast's window short.
      resetKey={instanceId}
    >
      {cardName} removed
    </Toast>
  );
}
