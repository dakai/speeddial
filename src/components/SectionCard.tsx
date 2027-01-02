import { GripVertical, Plus, Settings, Trash2 } from "lucide-react";
import type { Section } from "../types";
import { Tile } from "./Tile";

export type DragTarget = { sectionId: string; linkId: string | null };

type SectionCardProps = {
  section: Section;
  draggedLinkId: string | null;
  dropTarget: DragTarget | null;
  draggedSectionId: string | null;
  sectionDropTarget: boolean;
  onAddLink: () => void;
  onSectionSettings: () => void;
  onDeleteSection: () => void;
  onEditLink: (linkId: string) => void;
  onDeleteLink: (linkId: string) => void;
  onLinkDragStart: (linkId: string, sectionId: string) => void;
  onLinkDragEnd: () => void;
  onLinkDragOver: (sectionId: string, linkId: string | null) => void;
  onLinkDrop: (sectionId: string, linkId: string | null) => void;
  onSectionDragStart: (sectionId: string) => void;
  onSectionDragEnd: () => void;
  onSectionDragOver: (sectionId: string) => void;
  onSectionDrop: (sectionId: string) => void;
};

export function SectionCard({
  section,
  draggedLinkId,
  dropTarget,
  draggedSectionId,
  sectionDropTarget,
  onAddLink,
  onSectionSettings,
  onDeleteSection,
  onEditLink,
  onDeleteLink,
  onLinkDragStart,
  onLinkDragEnd,
  onLinkDragOver,
  onLinkDrop,
  onSectionDragStart,
  onSectionDragEnd,
  onSectionDragOver,
  onSectionDrop,
}: SectionCardProps) {
  const sectionIsDropTarget = dropTarget?.sectionId === section.id && dropTarget.linkId === null;
  const sectionIsDragging = draggedSectionId === section.id;

  return (
    <section
      className={`section-card ${sectionIsDropTarget ? "is-drop-target" : ""} ${sectionIsDragging ? "is-section-dragging" : ""} ${sectionDropTarget ? "is-section-drop-target" : ""}`}
      aria-labelledby={`section-${section.id}`}
      onDragOver={(event) => {
        if (draggedSectionId) {
          if (draggedSectionId === section.id) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          onSectionDragOver(section.id);
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        onLinkDragOver(section.id, null);
      }}
      onDrop={(event) => {
        if (draggedSectionId) {
          event.preventDefault();
          event.stopPropagation();
          if (draggedSectionId !== section.id) onSectionDrop(section.id);
          return;
        }
        event.preventDefault();
        onLinkDrop(section.id, null);
      }}
    >
      <header
        className="section-header"
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", section.id);
          const card = event.currentTarget.closest(".section-card");
          if (card) event.dataTransfer.setDragImage(card, 24, 24);
          onSectionDragStart(section.id);
        }}
        onDragEnd={onSectionDragEnd}
      >
        <div className="section-heading">
          <GripVertical size={14} className="section-grip" aria-hidden="true" />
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
              showThumbnail={section.layout !== "stack"}
              dragging={draggedLinkId === link.id}
              dropTarget={dropTarget?.sectionId === section.id && dropTarget.linkId === link.id}
              dragActive={draggedLinkId !== null}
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
