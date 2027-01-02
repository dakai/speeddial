import { Pencil, Trash2 } from "lucide-react";
import type { LinkItem } from "../types";

type TileProps = {
  link: LinkItem;
  preview?: boolean;
  showThumbnail?: boolean;
  dragging?: boolean;
  dropTarget?: boolean;
  dragActive?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onDragOver?: () => void;
  onDrop?: () => void;
};

function isImageRef(value: string): boolean {
  return /^https?:\/\//i.test(value) || value.startsWith("/uploads/");
}

function hostOf(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "mailto:" ? parsed.pathname : parsed.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function TileFace({ link, showThumbnail }: { link: LinkItem; showThumbnail: boolean }) {
  const iconIsImage = isImageRef(link.icon);
  const fallbackLetter = link.title.trim().charAt(0).toUpperCase() || "?";
  const thumbnail = showThumbnail ? link.thumbnail : "";

  return (
    <div className={`tile-face ${thumbnail ? "has-thumbnail" : ""}`}>
      {thumbnail ? (
        <img className="tile-thumbnail" src={thumbnail} alt="" loading="lazy" />
      ) : (
        <div className="tile-icon" aria-hidden="true">
          {iconIsImage ? <img src={link.icon} alt="" loading="lazy" /> : <span>{link.icon || fallbackLetter}</span>}
        </div>
      )}
      <div className="tile-caption">
        <span className="tile-title">{link.title}</span>
        <span className="tile-host">{hostOf(link.url)}</span>
      </div>
    </div>
  );
}

export function Tile({
  link,
  preview = false,
  showThumbnail = true,
  dragging = false,
  dropTarget = false,
  dragActive = true,
  onEdit,
  onDelete,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
}: TileProps) {
  if (preview) {
    return (
      <div className="tile-preview" aria-label={`Preview of ${link.title}`}>
        <TileFace link={link} showThumbnail={showThumbnail} />
      </div>
    );
  }

  return (
    <div
      className={`tile-wrap ${dragging ? "is-dragging" : ""} ${dropTarget ? "is-drop-target" : ""}`}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", link.id);
        onDragStart?.();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => {
        if (!dragActive) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        onDragOver?.();
      }}
      onDrop={(event) => {
        if (!dragActive) return;
        event.preventDefault();
        event.stopPropagation();
        onDrop?.();
      }}
    >
      <a
        className="tile-link"
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        title={`${link.title} — ${link.url}`}
        aria-label={`Open ${link.title}`}
        draggable={false}
      >
        <TileFace link={link} showThumbnail={showThumbnail} />
      </a>
      <div className="tile-actions">
        <button
          type="button"
          className="icon-btn glass"
          aria-label={`Edit ${link.title}`}
          title="Edit link"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onEdit?.();
          }}
        >
          <Pencil size={14} />
        </button>
        <button
          type="button"
          className="icon-btn glass danger"
          aria-label={`Delete ${link.title}`}
          title="Delete link"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onDelete?.();
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
