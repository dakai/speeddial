import { Upload } from "lucide-react";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { uploadImage } from "../api";
import type { BackgroundInfo, BackgroundSettings, BackgroundSource } from "../types";
import { Modal } from "./Modal";

type BackgroundSettingsModalProps = {
  settings: BackgroundSettings;
  current: BackgroundInfo | null;
  onClose: () => void;
  onSave: (settings: BackgroundSettings) => Promise<void>;
};

const SOURCE_OPTIONS: Array<{ value: BackgroundSource; label: string; hint: string }> = [
  { value: "bing", label: "Bing daily", hint: "Bing's daily landscape photo. No key." },
  { value: "wikimedia", label: "Wikimedia POTD", hint: "Wikimedia Commons Picture of the Day, 1920 px." },
  { value: "picsum", label: "Picsum daily", hint: "A daily pick from Unsplash photos via Lorem Picsum." },
  { value: "wallhaven", label: "Wallhaven", hint: "Top-rated 16:9 wallpaper of the day." },
  { value: "custom", label: "Custom image", hint: "Upload an image or use an http(s) image URL." },
];

export function BackgroundSettingsModal({ settings, current, onClose, onSave }: BackgroundSettingsModalProps) {
  const [source, setSource] = useState<BackgroundSource>(settings.source);
  const [customUrl, setCustomUrl] = useState(settings.customUrl);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      setCustomUrl(await uploadImage(file));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The image upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = customUrl.trim();
    if (source === "custom" && !trimmed) {
      setError("Upload an image or enter an image URL.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave({ source, customUrl: source === "custom" ? trimmed : "" });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The background could not be saved.");
      setBusy(false);
    }
  }

  return (
    <Modal title="Background" onClose={onClose} wide>
      <form className="modal-form" onSubmit={handleSubmit}>
        {current?.title ? (
          <p className="background-current">
            Current: <strong>{current.title}</strong>
          </p>
        ) : null}
        <div className="field">
          <span id="background-source-label">Image source</span>
          <div className="layout-options background-options" role="radiogroup" aria-labelledby="background-source-label">
            {SOURCE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={source === option.value}
                className={`layout-option ${source === option.value ? "selected" : ""}`}
                onClick={() => setSource(option.value)}
              >
                <span className="layout-option-text">
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </span>
              </button>
            ))}
          </div>
        </div>

        {source === "custom" ? (
          <div className="field">
            <span>Custom image</span>
            <div className="input-with-action">
              <input
                type="text"
                value={customUrl}
                onChange={(event) => setCustomUrl(event.target.value)}
                placeholder="https://… or upload an image"
                maxLength={2048}
                aria-label="Custom background image URL"
              />
              <label className="upload-btn" title="Upload background image">
                <Upload size={14} />
                <span>{uploading ? "Uploading…" : "Upload"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                  onChange={(event) => void handleUpload(event)}
                  hidden
                />
              </label>
            </div>
            {customUrl.trim() ? (
              <div className="asset-preview wide background-preview">
                <img src={customUrl} alt="Custom background preview" />
                <span>Background preview</span>
                <button type="button" className="text-btn" onClick={() => setCustomUrl("")}>
                  Clear
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy || uploading}>
            {busy ? "Saving…" : "Save background"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
