import * as Dialog from '@radix-ui/react-dialog';
import { useState, type ReactNode } from 'react';

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

export interface ModalProps {
  /** Called on Escape, an outside click, or an explicit close control. */
  onClose: () => void;
  /**
   * Where the sheet sits. `center` (default) is a centred card; `bottom` is a
   * sheet docked to the bottom edge. Both come from `theme.css`.
   */
  placement?: 'center' | 'bottom';
  /** Added to the shared `.mtg-modal-overlay` — an optional override, not required. */
  overlayClassName?: string;
  /**
   * Added to the shared `.mtg-modal-sheet` — an optional override. The
   * theme's defaults have zero specificity, so a class here always wins.
   * Radix portals the overlay and content as siblings, so an override that
   * changes `z-index` must keep the sheet above the overlay
   * (`--mtg-z-modal` over `--mtg-z-modal-overlay`) or the overlay eats every
   * click.
   */
  contentClassName?: string;
  children: ReactNode;
}

/**
 * A controlled modal dialog: mount it to show it, unmount it to hide it,
 * matching how every call site already manages visibility (`{open && <X
 * onClose={...} />}`) rather than toggling an `open` prop in place. `Dialog.Root`
 * is held permanently open for exactly that reason — the parent's own
 * mount/unmount is the show/hide mechanism.
 *
 * This exists because five hand-rolled backdrop+dialog components asserted
 * `aria-modal="true"` without enforcing it: no focus trap, no focus
 * restoration on close, no Escape handler, no scroll lock — Radix Dialog
 * supplies all four (see docs/rules-audit.md item 21). The scrim,
 * sheet, z-index scale, blur and `dvh` sizing come from `theme.css`, so every
 * app's dialogs look and stack the same; `overlayClassName`/`contentClassName`
 * are optional overrides.
 */
export function Modal({
  onClose,
  placement = 'center',
  overlayClassName,
  contentClassName,
  children,
}: ModalProps) {
  // Radix's *modal* Dialog.Content hardcodes its own onCloseAutoFocus
  // (preventDefault + focus whatever was registered via Dialog.Trigger) —
  // see @radix-ui/react-dialog's DialogContentModal. None of this
  // package's callers use Dialog.Trigger (they're all opened from external
  // state, per the mount/unmount contract above), so that triggerRef is
  // always null and focus silently landed nowhere on close — verified
  // against a live browser, not just jsdom. Capturing the real opener
  // ourselves and overriding the handler restores it correctly.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={join('mtg-modal-overlay', overlayClassName)} />
        {/* No Dialog.Description in any current caller; suppressing the
            aria-describedby warning is Radix's own documented workaround. */}
        <Dialog.Content
          className={join(
            'mtg-modal-sheet',
            placement === 'bottom' && 'mtg-modal-sheet--bottom',
            contentClassName,
          )}
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener?.focus();
          }}
        >
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface TriggerModalProps extends Omit<ModalProps, 'onClose'> {
  /** The control that opens the dialog; rendered as-is (`asChild`). */
  trigger: ReactNode;
  /** Controlled open state. Omit to let the dialog manage its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * Set when the content includes a `Dialog.Description`; otherwise
   * `aria-describedby` is suppressed so Radix doesn't warn.
   */
  hasDescription?: boolean;
}

/**
 * The trigger-style counterpart to `Modal`, for a dialog that owns its own
 * open button. Radix registers the trigger itself, so focus restoration on
 * close needs none of `Modal`'s opener bookkeeping. Same shared scrim, sheet
 * and z-index scale.
 */
export function TriggerModal({
  trigger,
  open,
  onOpenChange,
  hasDescription = false,
  placement = 'center',
  overlayClassName,
  contentClassName,
  children,
}: TriggerModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={join('mtg-modal-overlay', overlayClassName)} />
        <Dialog.Content
          className={join(
            'mtg-modal-sheet',
            placement === 'bottom' && 'mtg-modal-sheet--bottom',
            contentClassName,
          )}
          {...(hasDescription ? {} : { 'aria-describedby': undefined })}
        >
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Re-exported so callers don't need `@radix-ui/react-dialog` as a direct dependency just for these. */
export const ModalTitle = Dialog.Title;
export const ModalClose = Dialog.Close;
export const ModalDescription = Dialog.Description;
