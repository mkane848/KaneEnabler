import { useEffect, useState, type ReactNode } from 'react';

export interface ToastProps {
  children: ReactNode;
  /** An optional single action beside the message — the Undo in an undo toast. */
  action?: { label: string; onClick: () => void };
  onDismiss: () => void;
  /** Dismiss on its own after this long. Omit for a notice that should stay until acted on or closed. */
  autoDismissMs?: number;
  /**
   * Identifies which event this toast is for. A change restarts the
   * auto-dismiss timer, so a second toast replacing the first in the same
   * slot gets its own full window instead of inheriting the first's
   * remaining time.
   */
  resetKey?: string;
  /** `error` is announced as an alert; everything else politely, as a status. */
  tone?: 'default' | 'error';
}

/**
 * A non-blocking message pinned to the bottom of the viewport. The caller
 * owns whether it is mounted, as with `Modal`: render it to show it, unmount
 * it to hide it. The auto-dismiss timer pauses while the pointer or keyboard
 * focus is on the toast, so a message someone is reading or about to act on
 * doesn't vanish from under them.
 */
export function Toast({
  children,
  action,
  onDismiss,
  autoDismissMs,
  resetKey,
  tone = 'default',
}: ToastProps) {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (autoDismissMs === undefined || held) return;
    const timer = setTimeout(onDismiss, autoDismissMs);
    return () => clearTimeout(timer);
  }, [autoDismissMs, held, onDismiss, resetKey]);

  return (
    <div
      className={tone === 'error' ? 'mtg-toast mtg-toast-error' : 'mtg-toast'}
      role={tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="mtg-toast-text">{children}</span>
      {action && (
        <button type="button" className="mtg-toast-action" onClick={action.onClick}>
          {action.label}
        </button>
      )}
      <button type="button" className="mtg-toast-dismiss" onClick={onDismiss} aria-label="Dismiss">
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
