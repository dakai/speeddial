import { Pencil, Plus, Trash2 } from "lucide-react";
import type { Page } from "../types";
import { BrandMark } from "./BrandMark";

type SidebarProps = {
  pages: Page[];
  activePageId: string;
  onSelect: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
};

function linkCount(page: Page): number {
  return page.sections.reduce((total, section) => total + section.links.length, 0);
}

export function Sidebar({ pages, activePageId, onSelect, onAddPage, onRenamePage, onDeletePage }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <BrandMark size={22} />
        </span>
        <div>
          <p className="brand-name">Bujo Mark</p>
          <p className="brand-sub">links · tasks · notes</p>
        </div>
      </div>

      <div className="sidebar-label-row">
        <span className="sidebar-label">Collections</span>
        <button type="button" className="icon-btn" onClick={onAddPage} aria-label="New page" title="New page">
          <Plus size={16} />
        </button>
      </div>

      <nav className="page-list" aria-label="Link collections">
        {pages.map((page) => {
          const active = page.id === activePageId;
          return (
            <div key={page.id} className={`page-row ${active ? "active" : ""}`}>
              <button
                type="button"
                className="page-select"
                aria-current={active ? "page" : undefined}
                onClick={() => onSelect(page.id)}
              >
                <span className="page-dot" aria-hidden="true" />
                <span className="page-name">{page.name}</span>
                <span className="page-count">{linkCount(page)}</span>
              </button>
              <div className="page-actions">
                <button
                  type="button"
                  className="icon-btn glass"
                  aria-label={`Rename ${page.name}`}
                  title="Rename page"
                  onClick={() => onRenamePage(page.id)}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className="icon-btn glass danger"
                  aria-label={`Delete ${page.name}`}
                  title="Delete page"
                  onClick={() => onDeletePage(page.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          );
        })}
      </nav>

      <button type="button" className="new-page-btn" onClick={onAddPage}>
        <Plus size={16} />
        New collection
      </button>

      <div className="sidebar-footer">
        <span className="status-dot" aria-hidden="true" />
        <span>Saved on your NAS</span>
      </div>
    </aside>
  );
}
