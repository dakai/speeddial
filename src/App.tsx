import { Plus, RefreshCw, Settings } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import {
  getBackground,
  getBackgroundSettings,
  getState,
  mutateState,
  saveBackgroundSettings,
} from "./api";
import { BackgroundSettingsModal } from "./components/BackgroundSettingsModal";
import { BrandMark } from "./components/BrandMark";
import { ConfirmModal } from "./components/ConfirmModal";
import { JournalPanel } from "./components/JournalPanel";
import { LinkModal, type LinkFields } from "./components/LinkModal";
import { PromptModal } from "./components/PromptModal";
import { SectionCard, type DragTarget } from "./components/SectionCard";
import { SectionSettingsModal } from "./components/SectionSettingsModal";
import { Sidebar } from "./components/Sidebar";
import type {
  AppState,
  BackgroundInfo,
  BackgroundSettings,
  LinkItem,
  SectionLayout,
  SectionOption,
} from "./types";
import {
  DEFAULT_THEME,
  deriveAccentFromImage,
  readStoredTheme,
  writeStoredTheme,
  type AccentTheme,
} from "./theme";

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

type ModalState =
  | {
    kind: "prompt";
    title: string;
    label: string;
    initialValue?: string;
    placeholder?: string;
    confirmLabel?: string;
    onSubmit: (value: string) => Promise<void>;
  }
  | {
    kind: "confirm";
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => Promise<void>;
  }
  | {
    kind: "link";
    sectionId: string;
    link?: LinkItem;
  }
  | {
    kind: "section";
    sectionId: string;
    title: string;
    layout: SectionLayout;
  }
  | { kind: "background" };

function readStoredActivePage(): string {
  try {
    return localStorage.getItem("speeddial.active-page") ?? "";
  } catch {
    return "";
  }
}

function errorMessage(caught: unknown): string {
  return caught instanceof Error ? caught.message : "The request failed.";
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function countLinks(state: AppState): number {
  return state.pages.reduce(
    (total, page) => total + page.sections.reduce((sum, section) => sum + section.links.length, 0),
    0,
  );
}

export default function App() {
  const [data, setData] = useState<AppState | null>(null);
  const [background, setBackground] = useState<BackgroundInfo | null>(null);
  const [backgroundSettings, setBackgroundSettings] = useState<BackgroundSettings>({
    source: "bing",
    customUrl: "",
  });
  const [activePageId, setActivePageId] = useState(readStoredActivePage);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [draggedLink, setDraggedLink] = useState<{ linkId: string; sectionId: string } | null>(null);
  const [dropTarget, setDropTarget] = useState<DragTarget | null>(null);
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);
  const [sectionDropTargetId, setSectionDropTargetId] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(
    () => readStoredTheme(browserStorage(), "speeddial.accent.last") ?? DEFAULT_THEME,
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    Promise.all([
      getState(),
      getBackground().catch(() => null),
      getBackgroundSettings().catch(() => ({ source: "bing", customUrl: "" }) as BackgroundSettings),
    ])
      .then(([state, bg, settings]) => {
        if (cancelled) return;
        setData(state);
        setBackground(bg);
        setBackgroundSettings(settings);
        setLoading(false);
      })
      .catch((caught) => {
        if (cancelled) return;
        setLoadError(errorMessage(caught));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const imageUrl = background?.imageUrl;
    if (!imageUrl) return;
    const storage = browserStorage();
    const dateKey = `speeddial.accent.v2.${imageUrl}`;
    const cached = readStoredTheme(storage, dateKey);
    if (cached) {
      setAccentTheme(cached);
      writeStoredTheme(storage, "speeddial.accent.last", cached);
      return;
    }
    let cancelled = false;
    void deriveAccentFromImage(imageUrl).then((theme) => {
      if (cancelled) return;
      setAccentTheme(theme);
      writeStoredTheme(storage, dateKey, theme);
      writeStoredTheme(storage, "speeddial.accent.last", theme);
    });
    return () => {
      cancelled = true;
    };
  }, [background?.imageUrl]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (data && !data.pages.some((page) => page.id === activePageId) && data.pages[0]) {
      setActivePageId(data.pages[0].id);
    }
  }, [data, activePageId]);

  useEffect(() => {
    if (!activePageId) return;
    try {
      localStorage.setItem("speeddial.active-page", activePageId);
    } catch {
      // Local storage can be unavailable in private windows. The app still works.
    }
  }, [activePageId]);

  if (loading && !data) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <BrandMark size={30} />
        </div>
        <p>Loading your collections…</p>
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <BrandMark size={30} />
        </div>
        <h1>Bujo Mark could not load</h1>
        <p>{loadError}</p>
        <button type="button" className="btn primary" onClick={() => setReloadKey((value) => value + 1)}>
          <RefreshCw size={16} />
          Try again
        </button>
      </div>
    );
  }

  if (!data) return null;

  const pages = data.pages;
  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0];
  const sectionOptions: SectionOption[] = pages.flatMap((page) =>
    page.sections.map((section) => ({ id: section.id, title: section.title, pageName: page.name })),
  );
  const activeLinks = activePage
    ? activePage.sections.reduce((total, section) => total + section.links.length, 0)
    : 0;

  const timeLabel = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" }).format(now);

  function openPrompt(options: Omit<Extract<ModalState, { kind: "prompt" }>, "kind">) {
    setModal({ kind: "prompt", ...options });
  }

  function addPage() {
    openPrompt({
      title: "New collection",
      label: "Collection name",
      placeholder: "Work",
      confirmLabel: "Create",
      onSubmit: async (name) => {
        const next = await mutateState("/api/pages", "POST", { name });
        setData(next);
        const created = next.pages[next.pages.length - 1];
        if (created) setActivePageId(created.id);
        setModal(null);
      },
    });
  }

  function renamePage(pageId: string) {
    const page = pages.find((item) => item.id === pageId);
    if (!page) return;
    openPrompt({
      title: "Rename collection",
      label: "Collection name",
      initialValue: page.name,
      confirmLabel: "Save",
      onSubmit: async (name) => {
        setData(await mutateState(`/api/pages/${pageId}`, "PATCH", { name }));
        setModal(null);
      },
    });
  }

  function deletePage(pageId: string) {
    const page = pages.find((item) => item.id === pageId);
    if (!page) return;
    const links = page.sections.reduce((total, section) => total + section.links.length, 0);
    setModal({
      kind: "confirm",
      title: "Delete collection?",
      message: `Delete “${page.name}” with ${plural(page.sections.length, "section", "sections")} and ${plural(links, "link", "links")}? This cannot be undone.`,
      onConfirm: async () => {
        setData(await mutateState(`/api/pages/${pageId}`, "DELETE"));
        setModal(null);
      },
    });
  }

  function addSection() {
    if (!activePage) return;
    openPrompt({
      title: "New section",
      label: "Section title",
      placeholder: "Media",
      confirmLabel: "Create",
      onSubmit: async (title) => {
        setData(await mutateState(`/api/pages/${activePage.id}/sections`, "POST", { title }));
        setModal(null);
      },
    });
  }

  function openSectionSettings(sectionId: string, title: string, layout: SectionLayout) {
    setModal({ kind: "section", sectionId, title, layout });
  }

  async function saveSectionSettings(sectionId: string, values: { title: string; layout: SectionLayout }) {
    setData(await mutateState(`/api/sections/${sectionId}`, "PATCH", values));
    setModal(null);
  }

  function deleteSection(sectionId: string, title: string, linkCount: number) {
    setModal({
      kind: "confirm",
      title: "Delete section?",
      message: `Delete “${title}”${linkCount > 0 ? ` and its ${plural(linkCount, "link", "links")}` : ""}? This cannot be undone.`,
      onConfirm: async () => {
        setData(await mutateState(`/api/sections/${sectionId}`, "DELETE"));
        setModal(null);
      },
    });
  }

  function openAddLink(sectionId: string) {
    setModal({ kind: "link", sectionId });
  }

  function openEditLink(linkId: string) {
    if (!activePage) return;
    for (const section of activePage.sections) {
      const link = section.links.find((item) => item.id === linkId);
      if (link) {
        setModal({ kind: "link", sectionId: section.id, link });
        return;
      }
    }
  }

  function deleteLink(linkId: string, title: string) {
    setModal({
      kind: "confirm",
      title: "Delete link?",
      message: `Remove “${title}” from this section? This cannot be undone.`,
      onConfirm: async () => {
        setData(await mutateState(`/api/links/${linkId}`, "DELETE"));
        setModal(null);
      },
    });
  }

  async function saveLink(targetSectionId: string, fields: LinkFields, linkId?: string) {
    const next = linkId
      ? await mutateState(`/api/links/${linkId}`, "PATCH", { ...fields, sectionId: targetSectionId })
      : await mutateState(`/api/sections/${targetSectionId}/links`, "POST", fields);
    setData(next);
    setModal(null);
  }

  async function saveBackground(settings: BackgroundSettings) {
    const saved = await saveBackgroundSettings(settings);
    const nextBackground = await getBackground();
    setBackgroundSettings(saved);
    setBackground(nextBackground);
    setModal(null);
  }

  function handleLinkDragStart(linkId: string, sectionId: string) {
    setDraggedSectionId(null);
    setSectionDropTargetId(null);
    setDraggedLink({ linkId, sectionId });
  }

  function handleLinkDragEnd() {
    setDraggedLink(null);
    setDropTarget(null);
  }

  function handleLinkDragOver(sectionId: string, linkId: string | null) {
    if (!draggedLink) return;
    setDropTarget({ sectionId, linkId });
  }

  async function handleLinkDrop(sectionId: string, linkId: string | null) {
    const dragged = draggedLink;
    setDraggedLink(null);
    setDropTarget(null);
    if (!dragged) return;

    const targetSection = pages
      .flatMap((page) => page.sections)
      .find((section) => section.id === sectionId);
    if (!targetSection) return;

    const position = linkId ? targetSection.links.findIndex((link) => link.id === linkId) : targetSection.links.length;
    if (position < 0) return;

    try {
      setData(
        await mutateState("/api/links/move", "POST", {
          linkId: dragged.linkId,
          sectionId,
          position,
        }),
      );
    } catch (caught) {
      setToast(errorMessage(caught));
    }
  }

  function handleSectionDragStart(sectionId: string) {
    setDraggedLink(null);
    setDropTarget(null);
    setDraggedSectionId(sectionId);
  }

  function handleSectionDragEnd() {
    setDraggedSectionId(null);
    setSectionDropTargetId(null);
  }

  function handleSectionDragOver(sectionId: string) {
    if (!draggedSectionId || draggedSectionId === sectionId) return;
    setSectionDropTargetId(sectionId);
  }

  async function handleSectionDrop(targetSectionId: string) {
    const dragged = draggedSectionId;
    setDraggedSectionId(null);
    setSectionDropTargetId(null);
    if (!dragged || dragged === targetSectionId || !activePage) return;
    const position = activePage.sections.findIndex((section) => section.id === targetSectionId);
    if (position < 0) return;
    try {
      setData(await mutateState("/api/sections/move", "POST", { sectionId: dragged, position }));
    } catch (caught) {
      setToast(errorMessage(caught));
    }
  }

  const appStyle = {
    "--bg-image": background?.imageUrl ? `url("${background.imageUrl}")` : "none",
    "--accent": accentTheme.accent,
    "--accent-strong": accentTheme.accentStrong,
  } as CSSProperties;

  return (
    <div className="app" style={appStyle}>
      <Sidebar
        pages={pages}
        activePageId={activePage?.id ?? ""}
        onSelect={setActivePageId}
        onAddPage={addPage}
        onRenamePage={renamePage}
        onDeletePage={deletePage}
      />

      <main className="main">
        <header className="topbar">
          <div className="topbar-title">
            <p className="eyebrow">{dateLabel}</p>
            <h1>{activePage?.name ?? "Bujo Mark"}</h1>
            <p className="page-meta">
              {plural(activePage?.sections.length ?? 0, "section", "sections")} ·{" "}
              {plural(activeLinks, "link", "links")} · {countLinks({ pages })} saved
            </p>
          </div>
          <div className="topbar-right">
            <div className="clock" aria-label={`Current time ${timeLabel}`}>
              <span className="clock-time">{timeLabel}</span>
              <span className="clock-date">{dateLabel}</span>
            </div>
            <button
              type="button"
              className="btn ghost"
              onClick={() => setModal({ kind: "background" })}
              title="Background settings"
            >
              <Settings size={16} />
              Background
            </button>
            <button type="button" className="btn primary" onClick={addSection} disabled={!activePage}>
              <Plus size={17} />
              Add section
            </button>
          </div>
        </header>

        {activePage && activePage.sections.length > 0 ? (
          <div className="sections-grid">
            {activePage.sections.map((section) => (
              <SectionCard
                key={section.id}
                section={section}
                draggedLinkId={draggedLink?.linkId ?? null}
                dropTarget={dropTarget}
                draggedSectionId={draggedSectionId}
                sectionDropTarget={sectionDropTargetId === section.id}
                onAddLink={() => openAddLink(section.id)}
                onSectionSettings={() => openSectionSettings(section.id, section.title, section.layout)}
                onDeleteSection={() => deleteSection(section.id, section.title, section.links.length)}
                onEditLink={openEditLink}
                onDeleteLink={(linkId) => {
                  const link = section.links.find((item) => item.id === linkId);
                  if (link) deleteLink(linkId, link.title);
                }}
                onLinkDragStart={handleLinkDragStart}
                onLinkDragEnd={handleLinkDragEnd}
                onLinkDragOver={handleLinkDragOver}
                onLinkDrop={handleLinkDrop}
                onSectionDragStart={handleSectionDragStart}
                onSectionDragEnd={handleSectionDragEnd}
                onSectionDragOver={handleSectionDragOver}
                onSectionDrop={handleSectionDrop}
              />
            ))}
          </div>
        ) : (
          <div className="empty-page">
            <div className="empty-page-icon">
              <Plus size={26} />
            </div>
            <h2>This collection is empty</h2>
            <p>Add a section for a group of links, then add links inside it.</p>
            <button type="button" className="btn primary" onClick={addSection}>
              <Plus size={17} />
              Add section
            </button>
          </div>
        )}

        {background?.imageUrl ? (
          <a
            className="bg-credit"
            href={background.copyrightLink}
            target="_blank"
            rel="noopener noreferrer"
            title={background.copyright}
          >
            <span className="bg-credit-dot" aria-hidden="true" />
            {background.title}
          </a>
        ) : null}
      </main>

      <JournalPanel />

      {modal?.kind === "prompt" ? (
        <PromptModal
          title={modal.title}
          label={modal.label}
          initialValue={modal.initialValue}
          placeholder={modal.placeholder}
          confirmLabel={modal.confirmLabel}
          onClose={() => setModal(null)}
          onSubmit={modal.onSubmit}
        />
      ) : null}

      {modal?.kind === "confirm" ? (
        <ConfirmModal
          title={modal.title}
          message={modal.message}
          confirmLabel={modal.confirmLabel}
          onClose={() => setModal(null)}
          onConfirm={modal.onConfirm}
        />
      ) : null}

      {modal?.kind === "link" ? (
        <LinkModal
          link={modal.link}
          sectionId={modal.sectionId}
          sections={sectionOptions}
          onClose={() => setModal(null)}
          onSave={saveLink}
        />
      ) : null}

      {modal?.kind === "section" ? (
        <SectionSettingsModal
          title={modal.title}
          layout={modal.layout}
          onClose={() => setModal(null)}
          onSave={(values) => saveSectionSettings(modal.sectionId, values)}
        />
      ) : null}

      {modal?.kind === "background" ? (
        <BackgroundSettingsModal
          settings={backgroundSettings}
          current={background}
          onClose={() => setModal(null)}
          onSave={saveBackground}
        />
      ) : null}

      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
