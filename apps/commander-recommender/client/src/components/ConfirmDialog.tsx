import { ModalClose, ModalDescription, ModalTitle, TriggerModal } from '@mtg/ui';
import type { ReactNode } from 'react';

interface Props {
  /** The control that opens the dialog. */
  children: ReactNode;
  title: string;
  /** What the action will do, and anything the user can't undo afterwards. */
  description: string;
  /** Label for the destructive action. Say what happens, not "OK". */
  confirmLabel: string;
  onConfirm: () => void;
}

/**
 * A confirmation step in front of something destructive.
 *
 * Radix `Dialog` rather than `window.confirm`: the native one can't be
 * styled, is suppressible per-site, and blocks the whole tab. This also gets
 * focus trapping, Escape, and the same modal chrome as the rest of the app
 * for free.
 *
 * Cancel is deliberately the first control in the DOM, so it's what Radix
 * focuses on open — the safe option should be the one that Enter triggers.
 */
export function ConfirmDialog({ children, title, description, confirmLabel, onConfirm }: Props) {
  return (
    <TriggerModal trigger={children} contentClassName="dialog-content" hasDescription>
      <div className="mtg-card mtg-card-parchment dialog-card confirm-dialog-card">
        <div className="dialog-body">
          <ModalTitle className="mtg-heading dialog-name">{title}</ModalTitle>
          <ModalDescription className="confirm-description">{description}</ModalDescription>
          <div className="confirm-actions">
            <ModalClose asChild>
              <button type="button" className="mtg-btn mtg-btn-ghost page-button">
                Cancel
              </button>
            </ModalClose>
            <ModalClose asChild>
              <button
                type="button"
                className="mtg-btn mtg-btn-danger-solid danger-button"
                onClick={onConfirm}
              >
                {confirmLabel}
              </button>
            </ModalClose>
          </div>
        </div>
      </div>
    </TriggerModal>
  );
}
