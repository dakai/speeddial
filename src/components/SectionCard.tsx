import { Plus, Pencil, Trash2 } from "lucide-react";
import type { Section } from "../types";
import { Tile } from "./Tile";

type SectionCardProps = {
  section: Section;
  onAddLink: () => void;
  onEditSection: () => void;
  onDeleteSection: () => void;
  onEditLink: (linkId: string) => void;
  onDeleteLink: (linkId: string) => void;
};

export function SectionCard({
  section,
  onAddLink,
  onEditSection,
  onDeleteSection,
  onEditLink,
  onDeleteLink,
}: SectionCardProps) {
  return (
    <section className="section-card" aria-labelledby={`section-${section.id}`}>
      <header className="section-header">
        <div className="section-heading">
          <h2 id={`section-${section.id}`}>{section.title}</h2>
          <span className="count-pill">{section.links.length}</span>
        </div>
        <div className="section-actions">
          <button type="button" className="icon-btn" title="Add link" aria-label={`Add link to ${section.title}`} onClick={onAddLink}>
            <Plus size={16} />
          </button>
          <button type="button" className="icon-btn" title="Rename section" aria-label={`Rename ${section.title}`} onClick={onEditSection}>
            <Pencil size={15} />
          </button>
          <button
            type="button"
            className="icon-btn danger"
            title="Delete section"
            aria-label={`Delete ${section.title}`}
            onClick={onDeleteSection}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </header>

      {section.links.length === 0 ? (
        <button type="button" className="empty-section" onClick={onAddLink}>
          <Plus size={18} />
          <span>Add the first link</span>
        </button>
      ) : (
        <div className="tiles-grid">
          {section.links.map((link) => (
            <Tile
              key={link.id}
              link={link}
              onEdit={() => onEditLink(link.id)}
              onDelete={() => onDeleteLink(link.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
