import { Upload } from "lucide-react";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { uploadImage } from "../api";
import type { LinkItem, SectionOption } from "../types";
import { Modal } from "./Modal";
import { Tile } from "./Tile";

export type LinkFields = {
  title: string;
  url: string;
  icon: string;
  thumbnail: string;
  color: string;
};

type LinkModalProps = {
  link?: LinkItem;
  sectionId: string;
  sections: SectionOption[];
  onClose: () => void;
  onSave: (sectionId: string, fields: LinkFields, linkId?: string) => Promise<void>;
};

const QUICK_ICONS = ["🏠", "📺", "🎬", "📚", "🎵", "⚙️", "☁️", "🔎", "⬇️", "🎮", "📝", "🧰", "🌐", "📷", "💡", "🐦"];
const COLORS = ["#4f6ef7", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#8b5cf6", "#64748b"];

function isImageRef(value: string): boolean {
  return /^https?:\/\//i.test(value) || value.startsWith("/uploads/");
}

function previewUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return "https://example.com";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) return `https://${value}`;
  return value;
}

export function LinkModal({ link, sectionId, sections, onClose, onSave }: LinkModalProps) {
  const [title, setTitle] = useState(link?.title ?? "");
  const [url, setUrl] = useState(link?.url ?? "");
  const [icon, setIcon] = useState(link?.icon ?? "");
  const [thumbnail, setThumbnail] = useState(link?.thumbnail ?? "");
  const [color, setColor] = useState(link?.color || COLORS[0]!);
  const [targetSection, setTargetSection] = useState(sectionId);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<"icon" | "thumbnail" | null>(null);

  async function handleUpload(kind: "icon" | "thumbnail", event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(kind);
    setError("");
    try {
      const uploadedUrl = await uploadImage(file);
      if (kind === "icon") setIcon(uploadedUrl);
      else setThumbnail(uploadedUrl);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The image upload failed.");
    } finally {
      setUploading(null);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    if (!url.trim()) {
      setError("URL is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave(targetSection, { title, url, icon, thumbnail, color }, link?.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The request failed.");
      setBusy(false);
    }
  }

  const previewLink: LinkItem = {
    id: "preview",
    title: title.trim() || "Link title",
    url: previewUrl(url),
    icon,
    thumbnail,
    color,
  };

  return (
    <Modal title={link ? "Edit link" : "Add link"} onClose={onClose} wide>
      <form className="modal-form link-form" onSubmit={handleSubmit}>
        <div className="link-form-grid">
          <div className="link-form-fields">
            <label className="field">
              <span>Title</span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Jellyfin"
                maxLength={100}
                autoFocus
                required
              />
            </label>

            <label className="field">
              <span>URL</span>
              <input
                type="text"
                inputMode="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="http://192.168.10.207:30013"
                maxLength={2048}
                required
              />
            </label>

            <label className="field">
              <span>Section</span>
              <select value={targetSection} onChange={(event) => setTargetSection(event.target.value)}>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.pageName} / {section.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="field">
              <span>Icon</span>
              <div className="input-with-action">
                <input
                  type="text"
                  value={icon}
                  onChange={(event) => setIcon(event.target.value)}
                  placeholder="Emoji or image URL"
                  maxLength={500}
                />
                <label className="upload-btn" title="Upload icon image">
                  <Upload size={14} />
                  <span>{uploading === "icon" ? "Uploading…" : "Upload"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                    onChange={(event) => void handleUpload("icon", event)}
                    hidden
                  />
                </label>
              </div>
              <div className="emoji-row" role="group" aria-label="Quick icons">
                {QUICK_ICONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className={`emoji-btn ${icon === emoji ? "selected" : ""}`}
                    onClick={() => setIcon(emoji)}
                    aria-label={`Use ${emoji} as icon`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              {icon && isImageRef(icon) ? (
                <div className="asset-preview">
                  <img src={icon} alt="Icon preview" />
                  <span>Custom icon</span>
                  <button type="button" className="text-btn" onClick={() => setIcon("")}>Clear</button>
                </div>
              ) : null}
            </div>

            <div className="field">
              <span>Thumbnail</span>
              <div className="input-with-action">
                <input
                  type="text"
                  value={thumbnail}
                  onChange={(event) => setThumbnail(event.target.value)}
                  placeholder="Image URL or upload"
                  maxLength={2048}
                />
                <label className="upload-btn" title="Upload thumbnail image">
                  <Upload size={14} />
                  <span>{uploading === "thumbnail" ? "Uploading…" : "Upload"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                    onChange={(event) => void handleUpload("thumbnail", event)}
                    hidden
                  />
                </label>
              </div>
              {thumbnail ? (
                <div className="asset-preview wide">
                  <img src={thumbnail} alt="Thumbnail preview" />
                  <span>Custom thumbnail</span>
                  <button type="button" className="text-btn" onClick={() => setThumbnail("")}>Clear</button>
                </div>
              ) : null}
            </div>

            <div className="field">
              <span>Accent color</span>
              <div className="color-row">
                {COLORS.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    className={`color-swatch ${color.toLowerCase() === swatch ? "selected" : ""}`}
                    style={{ backgroundColor: swatch }}
                    onClick={() => setColor(swatch)}
                    aria-label={`Use color ${swatch}`}
                  />
                ))}
                <label className="color-custom" title="Custom color">
                  <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#4f6ef7"} onChange={(event) => setColor(event.target.value)} />
                  <span>Custom</span>
                </label>
              </div>
            </div>
          </div>

          <div className="link-form-preview">
            <span className="preview-label">Preview</span>
            <Tile link={previewLink} preview />
            <p className="preview-hint">
              {thumbnail ? "Thumbnail fills the rectangle." : "The icon and accent color show on the rectangle."}
            </p>
          </div>
        </div>

        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy || uploading !== null}>
            {busy ? "Saving…" : link ? "Save changes" : "Add link"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
