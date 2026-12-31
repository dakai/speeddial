import { useState } from "react";
import { Modal } from "./Modal";

type ConfirmModalProps = {
  title: string;
  message: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
};

export function ConfirmModal({ title, message, confirmLabel = "Delete", onClose, onConfirm }: ConfirmModalProps) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The request failed.");
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <p className="confirm-message">{message}</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="modal-actions">
        <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn danger" onClick={handleConfirm} disabled={busy} autoFocus>
          {busy ? "Deleting…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
