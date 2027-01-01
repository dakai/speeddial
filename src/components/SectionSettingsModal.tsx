import { useState, type FormEvent } from "react";
import { Modal } from "./Modal";
import type { SectionLayout } from "../types";

type SectionSettingsModalProps = {
  title: string;
  layout: SectionLayout;
  onClose: () => void;
  onSave: (values: { title: string; layout: SectionLayout }) => Promise<void>;
};

const LAYOUT_OPTIONS: Array<{ value: SectionLayout; label: string; hint: string }> = [
  { value: "tile", label: "Tile", hint: "Rectangular tiles in a grid" },
  { value: "stack", label: "Stack", hint: "Compact rows in one column" },
];

export function SectionSettingsModal({ title, layout, onClose, onSave }: SectionSettingsModalProps) {
  const [name, setName] = useState(title);
  const [nextLayout, setNextLayout] = useState<SectionLayout>(layout);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Section title is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave({ title: trimmed, layout: nextLayout });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The request failed.");
      setBusy(false);
    }
  }

  return (
    <Modal title="Section settings" onClose={onClose}>
      <form className="modal-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Section title</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            autoFocus
            required
          />
        </label>
        <div className="field">
          <span id="section-layout-label">Layout</span>
          <div className="layout-options" role="radiogroup" aria-labelledby="section-layout-label">
            {LAYOUT_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={nextLayout === option.value}
                className={`layout-option ${nextLayout === option.value ? "selected" : ""}`}
                onClick={() => setNextLayout(option.value)}
              >
                <span className={`layout-preview layout-preview-${option.value}`} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                <span className="layout-option-text">
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
