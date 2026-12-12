import { Modal, ModalClose, ModalDescription, ModalTitle } from '@mtg/ui';
import styles from './NewGameConfirmModal.module.css';
import sheet from './ModalSheet.module.css';

interface NewGameConfirmModalProps {
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Confirmation in front of "New game", on the app's shared modal rather than
 * `window.confirm` (unstyled, suppressible per-site, blocks the tab). Cancel
 * comes first in the DOM so it takes initial focus: the safe choice is the
 * one Enter triggers.
 */
export default function NewGameConfirmModal({ onClose, onConfirm }: NewGameConfirmModalProps) {
  return (
    <Modal onClose={onClose} placement="bottom" contentClassName={sheet.sheet}>
      <ModalTitle asChild>
        <h2 className={styles.title}>Start a new game?</h2>
      </ModalTitle>
      <ModalDescription className={styles.description}>
        This clears every tracked card and resets the turn to 1.
      </ModalDescription>
      <div className={styles.actions}>
        <ModalClose asChild>
          <button type="button" className="mtg-btn mtg-btn-ghost">
            Cancel
          </button>
        </ModalClose>
        <ModalClose asChild>
          <button type="button" className="mtg-btn mtg-btn-danger-solid" onClick={onConfirm}>
            Start new game
          </button>
        </ModalClose>
      </div>
    </Modal>
  );
}
