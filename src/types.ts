export type LinkItem = {
  id: string;
  title: string;
  url: string;
  icon: string;
  thumbnail: string;
  color: string;
};

export type SectionLayout = "tile" | "stack";

export type Section = {
  id: string;
  title: string;
  layout: SectionLayout;
  links: LinkItem[];
};

export type Page = {
  id: string;
  name: string;
  sections: Section[];
};

export type AppState = {
  pages: Page[];
};

export type BackgroundSource = "bing" | "wikimedia" | "picsum" | "wallhaven" | "custom";

export type BackgroundSettings = {
  source: BackgroundSource;
  customUrl: string;
};

export type BackgroundInfo = {
  date: string;
  title: string;
  copyright: string;
  copyrightLink: string;
  imageUrl: string | null;
  source?: BackgroundSource;
};

export type SectionOption = {
  id: string;
  title: string;
  pageName: string;
};

export type JournalKind = "task" | "event" | "note";
export type JournalStatus = "open" | "done" | "migrated" | "dropped";

export type JournalEntry = {
  id: string;
  kind: JournalKind;
  text: string;
  status: JournalStatus;
  day: string;
  position: number;
  migratedFrom: string;
  migratedTo: string;
  createdAt: number;
  updatedAt: number;
};

export type JournalDay = {
  day: string;
  today: string;
  month: string;
  entries: JournalEntry[];
  calendar: Record<string, number>;
};
