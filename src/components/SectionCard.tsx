import { Plus, Settings, Trash2 } from "lucide-react";
import type { Section } from "../types";
import { Tile } from "./Tile";

export type DragTarget = { sectionId: string; linkId: string | null };

type SectionCardProps = {
  section: Section;
  draggedLinkId: string | null;
  dropTarget: DragTarget | null;
  onAddLink: () => void;
  onSectionSettings: () => void;
  onDeleteSection: () => void;
  onEditLink: (linkId: string) => void;
  onDeleteLink: (linkId: string) => void;
  onLinkDragStart: (linkId: string, sectionId: string) => void;
  onLinkDragEnd: () => void;
  onLinkDragOver: (sectionId: string, linkId: string | null) => void;
  onLinkDrop: (sectionId: string, linkId: string | null) => void;
};

export function SectionCard({
  section,
  draggedLinkId,
  dropTarget,
  onAddLink,
  onSectionSettings,
  onDeleteSection,
  onEditLink,
  onDeleteLink,
  onLinkDragStart,
  onLinkDragEnd,
  onLinkDragOver,
  onLinkDrop,
}: SectionCardProps) {
  const sectionIsDropTarget = dropTarget?.sectionId === section.id && dropTarget.linkId === null;

  return (
    <section
      className={`section-card ${sectionIsDropTarget ? "is-drop-target" : ""}`}
      aria-labelledby={`section-${section.id}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        onLinkDragOver(section.id, null);
      }}
      onDrop={(event) => {
        event.preventDefault();
        onLinkDrop(section.id, null);
      }}
    >
      <header className="section-header">
        <div className="section-heading">
          <h2 id={`section-${section.id}`}>{section.title}</h2>
          <span className="count-pill">{section.links.length}</span>
        </div>
        <div className="section-actions">
          <button type="button" className="icon-btn" title="Add link" aria-label={`Add link to ${section.title}`} onClick={onAddLink}>
            <Plus size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Section settings"
            aria-label={`Section settings for ${section.title}`}
            onClick={onSectionSettings}
          >
            <Settings size={15} />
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
        <div className={`tiles-grid ${section.layout === "stack" ? "layout-stack" : ""}`}>
          {section.links.map((link) => (
            <Tile
              key={link.id}
              link={link}
              dragging={draggedLinkId === link.id}
              dropTarget={dropTarget?.sectionId === section.id && dropTarget.linkId === link.id}
              onEdit={() => onEditLink(link.id)}
              onDelete={() => onDeleteLink(link.id)}
              onDragStart={() => onLinkDragStart(link.id, section.id)}
              onDragEnd={onLinkDragEnd}
              onDragOver={() => onLinkDragOver(section.id, link.id)}
              onDrop={() => onLinkDrop(section.id, link.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
