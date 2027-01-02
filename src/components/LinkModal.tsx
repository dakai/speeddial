import { Camera, Search, Upload } from "lucide-react";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { captureScreenshot, uploadImage } from "../api";
import type { LinkItem, SectionOption } from "../types";
import { Modal } from "./Modal";
import { Tile } from "./Tile";

export type LinkFields = {
  title: string;
  url: string;
  icon: string;
  thumbnail: string;
};

type LinkModalProps = {
  link?: LinkItem;
  sectionId: string;
  sections: SectionOption[];
  onClose: () => void;
  onSave: (sectionId: string, fields: LinkFields, linkId?: string) => Promise<void>;
};

const QUICK_ICONS = ["🏠", "📺", "🎬", "📚", "🎵", "⚙️", "☁️", "🔎", "⬇️", "🎮", "📝", "🧰", "🌐", "📷", "💡", "🐦"];
const DASHBOARD_ICON_BASE = "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/";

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
  const [targetSection, setTargetSection] = useState(sectionId);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<"icon" | "thumbnail" | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [iconQuery, setIconQuery] = useState("");
  const [dashboardIcons, setDashboardIcons] = useState<[string, string][] | null>(null);

  useEffect(() => {
    let live = true;
    void import("../data/dashboard-icons.json").then((module) => {
      if (live) setDashboardIcons(module.default as [string, string][]);
    });
    return () => {
      live = false;
    };
  }, []);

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

  async function handleCapture() {
    if (!url.trim()) {
      setError("Enter a URL first.");
      return;
    }
    setCapturing(true);
    setError("");
    try {
      setThumbnail(await captureScreenshot(url));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The screenshot capture failed.");
    } finally {
      setCapturing(false);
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
      await onSave(targetSection, { title, url, icon, thumbnail }, link?.id);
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
    color: "",
  };

  const iconQueryKey = iconQuery.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const iconMatches = dashboardIcons && iconQueryKey
    ? dashboardIcons
      .filter(
        ([name, file]) =>
          name.toLowerCase().replace(/[^a-z0-9]/g, "").includes(iconQueryKey) ||
          file.toLowerCase().replace(/[^a-z0-9]/g, "").includes(iconQueryKey),
      )
      .sort(
        (a, b) =>
          Number(b[0].toLowerCase().replace(/[^a-z0-9]/g, "").startsWith(iconQueryKey)) -
          Number(a[0].toLowerCase().replace(/[^a-z0-9]/g, "").startsWith(iconQueryKey)),
      )
    : [];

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
              <div className="dashboard-search">
                <Search size={14} />
                <input
                  type="search"
                  value={iconQuery}
                  onChange={(event) => setIconQuery(event.target.value)}
                  placeholder="Search Dashboard Icons (Jellyfin, Kavita, Pi-hole…)"
                  aria-label="Search Dashboard Icons"
                  maxLength={100}
                />
              </div>
              {iconQueryKey ? (
                iconMatches.length ? (
                  <>
                    <div className="dashboard-results" role="group" aria-label="Dashboard Icons">
                      {iconMatches.slice(0, 24).map(([name, file]) => {
                        const iconUrl = `${DASHBOARD_ICON_BASE}${file}`;
                        return (
                          <button
                            key={file}
                            type="button"
                            className={`dashboard-btn ${icon === iconUrl ? "selected" : ""}`}
                            onClick={() => setIcon(iconUrl)}
                            aria-label={`Use ${name} icon`}
                            title={name}
                          >
                            <img src={iconUrl} alt="" loading="lazy" />
                            <span>{name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {iconMatches.length > 24 ? (
                      <p className="dashboard-count">
                        Showing 24 of {iconMatches.length} matches. Keep typing to narrow down.
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="dashboard-count">
                    {dashboardIcons ? "No Dashboard Icons match that search." : "Loading Dashboard Icons…"}
                  </p>
                )
              ) : null}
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
                <button
                  type="button"
                  className="upload-btn"
                  title="Capture the page as the tile screenshot"
                  onClick={() => void handleCapture()}
                  disabled={capturing || uploading !== null || busy}
                >
                  <Camera size={14} />
                  <span>{capturing ? "Capturing…" : "Capture"}</span>
                </button>
              </div>
              {thumbnail ? (
                <div className="asset-preview wide">
                  <img src={thumbnail} alt="Thumbnail preview" />
                  <span>Custom thumbnail</span>
                  <button type="button" className="text-btn" onClick={() => setThumbnail("")}>Clear</button>
                </div>
              ) : null}
            </div>

          </div>

          <div className="link-form-preview">
            <span className="preview-label">Preview</span>
            <Tile link={previewLink} preview />
            <p className="preview-hint">
              {thumbnail
                ? "Shown as the screenshot in tile layout. Stack layout shows the icon."
                : "Tile layout shows this icon when there is no screenshot."}
            </p>
          </div>
        </div>

        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={busy || uploading !== null || capturing}>
            {busy ? "Saving…" : link ? "Save changes" : "Add link"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
