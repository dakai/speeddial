import { Pencil, Trash2 } from "lucide-react";
import type { CSSProperties } from "react";
import type { LinkItem } from "../types";

type TileProps = {
  link: LinkItem;
  preview?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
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

function TileFace({ link }: { link: LinkItem }) {
  const iconIsImage = isImageRef(link.icon);
  const fallbackLetter = link.title.trim().charAt(0).toUpperCase() || "?";
  const color = link.color || "#4f6ef7";
  const style = { "--tile-color": color } as CSSProperties;

  return (
    <div className={`tile-face ${link.thumbnail ? "has-thumbnail" : ""}`} style={style}>
      {link.thumbnail ? (
        <img className="tile-thumbnail" src={link.thumbnail} alt="" loading="lazy" />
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

export function Tile({ link, preview = false, onEdit, onDelete }: TileProps) {
  if (preview) {
    return (
      <div className="tile-preview" aria-label={`Preview of ${link.title}`}>
        <TileFace link={link} />
      </div>
    );
  }

  return (
    <div className="tile-wrap">
      <a
        className="tile-link"
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        title={`${link.title} — ${link.url}`}
        aria-label={`Open ${link.title}`}
      >
        <TileFace link={link} />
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
