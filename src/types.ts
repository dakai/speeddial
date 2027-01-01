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

export type BackgroundInfo = {
  date: string;
  title: string;
  copyright: string;
  copyrightLink: string;
  imageUrl: string | null;
};

export type SectionOption = {
  id: string;
  title: string;
  pageName: string;
};
