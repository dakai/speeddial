import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";

export type Link = {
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
  links: Link[];
};

export type Page = {
  id: string;
  name: string;
  sections: Section[];
};

export type State = {
  pages: Page[];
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

export type BackgroundSource = "bing" | "wikimedia" | "picsum" | "wallhaven" | "custom";

export type BackgroundSettings = {
  source: BackgroundSource;
  customUrl: string;
};

export type Background = {
  date: string;
  title: string;
  copyright: string;
  copyrightLink: string;
  imageUrl: string;
  source: BackgroundSource;
};

export type AppOptions = {
  dataDir: string;
  distDir?: string;
  bingMarket?: string;
  fetchImpl?: typeof fetch;
  now?: () => Date;
};

export type App = {
  fetch: (req: Request) => Promise<Response>;
  close: () => void;
  getState: () => State;
};

type PageRow = { id: string; name: string; position: number };
type SectionRow = { id: string; page_id: string; title: string; layout: string; position: number };
type LinkRow = {
  id: string;
  section_id: string;
  title: string;
  url: string;
  icon: string;
  thumbnail: string;
  color: string;
  position: number;
};
type JournalRow = {
  id: string;
  kind: string;
  text: string;
  status: string;
  day: string;
  position: number;
  migrated_from: string;
  migrated_to: string;
  created_at: number;
  updated_at: number;
};

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_JSON_BYTES = 64 * 1024;
const BING_REFRESH_MS = 10 * 60 * 1000;
const BING_IMAGE_HOST = "https://www.bing.com";

const UPLOAD_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

const MIME_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  ico: "image/x-icon",
  woff2: "font/woff2",
};

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data: blob: http: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function normalizeUrl(raw: string): string | null {
  let value = raw.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (!["http:", "https:", "mailto:"].includes(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const BACKGROUND_SOURCES: readonly BackgroundSource[] = ["bing", "wikimedia", "picsum", "wallhaven", "custom"];

function isBackgroundSource(value: unknown): value is BackgroundSource {
  return typeof value === "string" && (BACKGROUND_SOURCES as readonly string[]).includes(value);
}

function parseBackgroundSettings(body: Record<string, unknown>): BackgroundSettings {
  if (!isBackgroundSource(body.source)) {
    throw new HttpError(400, "Background source must be bing, wikimedia, picsum, wallhaven, or custom.");
  }
  const source = body.source;
  const rawCustom = optionalText(body.customUrl, "Custom background URL", 2048);
  if (source !== "custom") return { source, customUrl: rawCustom };
  if (!rawCustom) throw new HttpError(400, "Custom background needs an uploaded image or an http(s) URL.");
  if (rawCustom.startsWith("/uploads/")) {
    if (!/^\/uploads\/[A-Za-z0-9_-]+\.(png|jpg|jpeg|webp|gif|avif)$/.test(rawCustom)) {
      throw new HttpError(400, "Custom background must be an uploaded image or an http(s) URL.");
    }
    return { source, customUrl: rawCustom };
  }
  const url = normalizeUrl(rawCustom);
  if (!url || !/^https?:\/\//i.test(url)) {
    throw new HttpError(400, "Custom background must be an uploaded image or an http(s) URL.");
  }
  return { source, customUrl: url };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function parseLayout(value: unknown): SectionLayout {
  if (value === "tile" || value === "stack") return value;
  throw new HttpError(400, "Layout must be tile or stack.");
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(value: unknown, field: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, `${field} must be a date like 2027-01-01.`);
  }
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new HttpError(400, `${field} must be a real calendar date.`);
  }
  return value;
}

function parseMonthKey(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) {
    throw new HttpError(400, "month must be a month like 2027-01.");
  }
  const month = Number(value.slice(5, 7));
  if (month < 1 || month > 12) throw new HttpError(400, "month must be a real month.");
  return value;
}

function parseJournalKind(value: unknown): JournalKind {
  if (value === "task" || value === "event" || value === "note") return value;
  throw new HttpError(400, "kind must be task, event, or note.");
}

function parseJournalStatus(value: unknown): JournalStatus {
  if (value === "open" || value === "done" || value === "migrated" || value === "dropped") return value;
  throw new HttpError(400, "status must be open, done, migrated, or dropped.");
}

function isAllowedImageRef(value: string): boolean {
  if (value === "") return true;
  if (value.startsWith("/uploads/")) return /^\/uploads\/[A-Za-z0-9_-]+\.(png|jpg|jpeg|webp|gif|avif)(\?v=\d+)?$/.test(value);
  return normalizeUrl(value) !== null;
}

function requireText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new HttpError(400, `${field} is required.`);
  const text = value.trim();
  if (!text) throw new HttpError(400, `${field} is required.`);
  if (text.length > max) throw new HttpError(400, `${field} must be at most ${max} characters.`);
  return text;
}

function optionalText(value: unknown, field: string, max: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new HttpError(400, `${field} must be a string.`);
  const text = value.trim();
  if (text.length > max) throw new HttpError(400, `${field} must be at most ${max} characters.`);
  return text;
}

function parseLinkFields(body: Record<string, unknown>) {
  const title = requireText(body.title, "Title", 100);
  const rawUrl = requireText(body.url, "URL", 2048);
  const url = normalizeUrl(rawUrl);
  if (!url) throw new HttpError(400, "URL must use http, https, or mailto.");

  const icon = optionalText(body.icon, "Icon", 500);
  if (!isAllowedImageRef(icon)) throw new HttpError(400, "Icon must be an emoji, an image URL, or an uploaded image.");

  const thumbnail = optionalText(body.thumbnail, "Thumbnail", 2048);
  if (!isAllowedImageRef(thumbnail)) {
    throw new HttpError(400, "Thumbnail must be an image URL or an uploaded image.");
  }

  const color = optionalText(body.color, "Color", 16);
  if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) throw new HttpError(400, "Color must be a hex value such as #3b82f6.");

  return { title, url, icon, thumbnail, color };
}

function utcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10).replace(/-/g, "");
}

function withHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function jsonResponse(data: unknown, status = 200): Response {
  return withHeaders(
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    }),
  );
}

function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) return jsonResponse({ error: error.message }, error.status);
  console.error("[speeddial] request failed", error);
  return jsonResponse({ error: "Internal server error." }, 500);
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_JSON_BYTES) throw new HttpError(413, "Request body is too large.");
  const text = await req.text();
  if (text.length > MAX_JSON_BYTES) throw new HttpError(413, "Request body is too large.");
  if (!text.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new HttpError(400, "Request body must be a JSON object.");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

export function createApp(options: AppOptions): App {
  const dataDir = resolve(options.dataDir);
  const uploadsDir = join(dataDir, "uploads");
  const bingDir = join(dataDir, "bing");
  const backgroundDir = join(dataDir, "backgrounds");
  const distDir = options.distDir ? resolve(options.distDir) : null;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date());
  const bingMarket = options.bingMarket ?? "en-US";

  mkdirSync(uploadsDir, { recursive: true });
  mkdirSync(bingDir, { recursive: true });
  mkdirSync(backgroundDir, { recursive: true });

  const db = new Database(join(dataDir, "speeddial.db"));
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      position INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sections (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      layout TEXT NOT NULL DEFAULT 'tile',
      position INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS links (
      id TEXT PRIMARY KEY,
      section_id TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '',
      thumbnail TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL DEFAULT 'task',
      text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      day TEXT NOT NULL,
      position INTEGER NOT NULL,
      migrated_from TEXT NOT NULL DEFAULT '',
      migrated_to TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sections_page ON sections(page_id, position);
    CREATE INDEX IF NOT EXISTS idx_links_section ON links(section_id, position);
    CREATE INDEX IF NOT EXISTS idx_journal_day ON journal_entries(day, position);
  `);

  const sectionColumns = db.query<{ name: string }, []>("PRAGMA table_info(sections)").all();
  if (!sectionColumns.some((column) => column.name === "layout")) {
    db.exec("ALTER TABLE sections ADD COLUMN layout TEXT NOT NULL DEFAULT 'tile'");
  }

  const pageCount = db.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM pages").get()?.count ?? 0;
  if (pageCount === 0) seed();

  function insertPage(name: string, position: number): string {
    const id = crypto.randomUUID();
    db.query("INSERT INTO pages (id, name, position, created_at) VALUES (?, ?, ?, ?)").run(id, name, position, Date.now());
    return id;
  }

  function insertSection(pageId: string, title: string, position: number, layout: SectionLayout = "tile"): string {
    const id = crypto.randomUUID();
    db.query("INSERT INTO sections (id, page_id, title, layout, position, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
      id,
      pageId,
      title,
      layout,
      position,
      Date.now(),
    );
    return id;
  }

  function insertLink(
    sectionId: string,
    fields: { title: string; url: string; icon: string; thumbnail: string; color: string },
    position: number,
  ): string {
    const id = crypto.randomUUID();
    db.query(
      "INSERT INTO links (id, section_id, title, url, icon, thumbnail, color, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(id, sectionId, fields.title, fields.url, fields.icon, fields.thumbnail, fields.color, position, Date.now());
    return id;
  }

  function moveLink(linkId: string, targetSectionId: string, rawPosition: number) {
    const existing = requireLink(linkId);
    requireSection(targetSectionId);
    const sourceSectionId = existing.section_id;
    const targetIds = db
      .query<{ id: string }, [string, string]>(
        "SELECT id FROM links WHERE section_id = ? AND id != ? ORDER BY position, created_at",
      )
      .all(targetSectionId, linkId)
      .map((row) => row.id);
    const position = Math.max(0, Math.min(Math.trunc(rawPosition), targetIds.length));
    const orderedTarget = [...targetIds.slice(0, position), linkId, ...targetIds.slice(position)];
    const sourceIds =
      sourceSectionId === targetSectionId
        ? []
        : db
          .query<{ id: string }, [string, string]>(
            "SELECT id FROM links WHERE section_id = ? AND id != ? ORDER BY position, created_at",
          )
          .all(sourceSectionId, linkId)
          .map((row) => row.id);

    const tx = db.transaction(() => {
      if (sourceSectionId !== targetSectionId) {
        db.query("UPDATE links SET section_id = ? WHERE id = ?").run(targetSectionId, linkId);
      }
      orderedTarget.forEach((id, index) => {
        db.query("UPDATE links SET position = ? WHERE id = ?").run(index, id);
      });
      sourceIds.forEach((id, index) => {
        db.query("UPDATE links SET position = ? WHERE id = ?").run(index, id);
      });
    });
    tx();
  }

  function moveSection(sectionId: string, rawPosition: number) {
    const existing = requireSection(sectionId);
    const ids = db
      .query<{ id: string }, [string, string]>(
        "SELECT id FROM sections WHERE page_id = ? AND id != ? ORDER BY position, created_at",
      )
      .all(existing.page_id, sectionId)
      .map((row) => row.id);
    const position = Math.max(0, Math.min(Math.trunc(rawPosition), ids.length));
    const ordered = [...ids.slice(0, position), sectionId, ...ids.slice(position)];
    const tx = db.transaction(() => {
      ordered.forEach((id, index) => {
        db.query("UPDATE sections SET position = ? WHERE id = ?").run(index, id);
      });
    });
    tx();
  }

  function seed() {
    const seedData: Array<{
      name: string;
      sections: Array<{
        title: string;
        links: Array<{ title: string; url: string; icon: string; color: string }>;
      }>;
    }> = [
        {
          name: "Home",
          sections: [
            {
              title: "NAS Services",
              links: [
                { title: "TrueNAS", url: "http://192.168.10.207:81", icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/truenas.svg", color: "#0ea5e9" },
                { title: "Jellyfin", url: "http://192.168.10.207:30013", icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/jellyfin.svg", color: "#7c3aed" },
                { title: "Kavita", url: "http://192.168.10.207:30069", icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/kavita.svg", color: "#f59e0b" },
                { title: "AriaNg", url: "http://192.168.10.207:6880", icon: "⬇️", color: "#10b981" },
                { title: "BirdNET-Go", url: "http://192.168.10.207:8080", icon: "🐦", color: "#22c55e" },
                { title: "Unmanic", url: "http://192.168.10.207:30123", icon: "🎞️", color: "#ef4444" },
                { title: "Jackett", url: "http://192.168.10.207:30118", icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/jackett-light.svg", color: "#64748b" },
                { title: "Fugleramme", url: "http://192.168.10.207:8090", icon: "🖼️", color: "#ec4899" },
              ],
            },
            {
              title: "Everyday",
              links: [
                { title: "GitHub", url: "https://github.com", icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/github-light.svg", color: "#24292f" },
                { title: "YouTube", url: "https://youtube.com", icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/youtube.svg", color: "#dc2626" },
                { title: "Hacker News", url: "https://news.ycombinator.com", icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/hacker-news.svg", color: "#f97316" },
                { title: "Wikipedia", url: "https://wikipedia.org", icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/wikipedia-light.svg", color: "#475569" },
              ],
            },
          ],
        },
      ];

    const seedTx = db.transaction(() => {
      seedData.forEach((page, pageIndex) => {
        const pageId = insertPage(page.name, pageIndex);
        page.sections.forEach((section, sectionIndex) => {
          const sectionId = insertSection(pageId, section.title, sectionIndex);
          section.links.forEach((link, linkIndex) => {
            insertLink(
              sectionId,
              { title: link.title, url: link.url, icon: link.icon, thumbnail: "", color: link.color },
              linkIndex,
            );
          });
        });
      });
    });
    seedTx();
  }

  function getState(): State {
    const pages = db
      .query<PageRow, []>("SELECT id, name, position FROM pages ORDER BY position, created_at")
      .all();
    const sections = db
      .query<SectionRow, []>("SELECT id, page_id, title, layout, position FROM sections ORDER BY position, created_at")
      .all();
    const links = db
      .query<LinkRow, []>(
        "SELECT id, section_id, title, url, icon, thumbnail, color, position FROM links ORDER BY position, created_at",
      )
      .all();

    return {
      pages: pages.map((page) => ({
        id: page.id,
        name: page.name,
        sections: sections
          .filter((section) => section.page_id === page.id)
          .map((section) => ({
            id: section.id,
            title: section.title,
            layout: section.layout === "stack" ? "stack" : "tile",
            links: links
              .filter((link) => link.section_id === section.id)
              .map((link) => ({
                id: link.id,
                title: link.title,
                url: link.url,
                icon: link.icon,
                thumbnail: link.thumbnail,
                color: link.color,
              })),
          })),
      })),
    };
  }

  function stateResponse(): Response {
    return jsonResponse({ state: getState() });
  }

  function nextPagePosition(): number {
    return (db.query<{ value: number | null }, []>("SELECT MAX(position) AS value FROM pages").get()?.value ?? -1) + 1;
  }

  function nextSectionPosition(pageId: string): number {
    return (
      (db
        .query<{ value: number | null }, [string]>("SELECT MAX(position) AS value FROM sections WHERE page_id = ?")
        .get(pageId)?.value ?? -1) + 1
    );
  }

  function nextLinkPosition(sectionId: string): number {
    return (
      (db
        .query<{ value: number | null }, [string]>("SELECT MAX(position) AS value FROM links WHERE section_id = ?")
        .get(sectionId)?.value ?? -1) + 1
    );
  }

  function requirePage(id: string) {
    const page = db.query<PageRow, [string]>("SELECT id, name, position FROM pages WHERE id = ?").get(id);
    if (!page) throw new HttpError(404, "Page not found.");
    return page;
  }

  function requireSection(id: string) {
    const section = db
      .query<SectionRow, [string]>("SELECT id, page_id, title, layout, position FROM sections WHERE id = ?")
      .get(id);
    if (!section) throw new HttpError(404, "Section not found.");
    return section;
  }

  function requireLink(id: string) {
    const link = db
      .query<LinkRow, [string]>(
        "SELECT id, section_id, title, url, icon, thumbnail, color, position FROM links WHERE id = ?",
      )
      .get(id);
    if (!link) throw new HttpError(404, "Link not found.");
    return link;
  }

  function journalRowToEntry(row: JournalRow): JournalEntry {
    return {
      id: row.id,
      kind: row.kind === "event" || row.kind === "note" ? row.kind : "task",
      text: row.text,
      status:
        row.status === "done" || row.status === "migrated" || row.status === "dropped" ? row.status : "open",
      day: row.day,
      position: row.position,
      migratedFrom: row.migrated_from,
      migratedTo: row.migrated_to,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function todayKey(): string {
    return localDateKey(now());
  }

  function nextJournalPosition(day: string): number {
    return (
      (db
        .query<{ value: number | null }, [string]>("SELECT MAX(position) AS value FROM journal_entries WHERE day = ?")
        .get(day)?.value ?? -1) + 1
    );
  }

  function listJournalEntries(day: string): JournalEntry[] {
    return db
      .query<JournalRow, [string]>(
        "SELECT id, kind, text, status, day, position, migrated_from, migrated_to, created_at, updated_at FROM journal_entries WHERE day = ? ORDER BY position, created_at",
      )
      .all(day)
      .map(journalRowToEntry);
  }

  function requireJournalEntry(id: string): JournalEntry {
    const row = db
      .query<JournalRow, [string]>(
        "SELECT id, kind, text, status, day, position, migrated_from, migrated_to, created_at, updated_at FROM journal_entries WHERE id = ?",
      )
      .get(id);
    if (!row) throw new HttpError(404, "Entry not found.");
    return journalRowToEntry(row);
  }

  function insertJournalEntry(fields: {
    kind: JournalKind;
    text: string;
    status: JournalStatus;
    day: string;
    migratedFrom?: string;
  }): JournalEntry {
    const id = crypto.randomUUID();
    const timestamp = now().getTime();
    const status = fields.kind === "task" ? fields.status : "open";
    db.query(
      "INSERT INTO journal_entries (id, kind, text, status, day, position, migrated_from, migrated_to, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)",
    ).run(
      id,
      fields.kind,
      fields.text,
      status,
      fields.day,
      nextJournalPosition(fields.day),
      fields.migratedFrom ?? "",
      timestamp,
      timestamp,
    );
    return requireJournalEntry(id);
  }

  function migrateJournal(today: string): number {
    const due = db
      .query<JournalRow, [string]>(
        "SELECT id, kind, text, status, day, position, migrated_from, migrated_to, created_at, updated_at FROM journal_entries WHERE kind = 'task' AND status = 'open' AND day < ? ORDER BY day, position, created_at",
      )
      .all(today);
    if (due.length === 0) return 0;
    const tx = db.transaction(() => {
      for (const row of due) {
        const id = crypto.randomUUID();
        const timestamp = now().getTime();
        db.query(
          "INSERT INTO journal_entries (id, kind, text, status, day, position, migrated_from, migrated_to, created_at, updated_at) VALUES (?, 'task', ?, 'open', ?, ?, ?, '', ?, ?)",
        ).run(id, row.text, today, nextJournalPosition(today), row.day, timestamp, timestamp);
        db.query("UPDATE journal_entries SET status = 'migrated', migrated_to = ?, updated_at = ? WHERE id = ?").run(
          id,
          timestamp,
          row.id,
        );
      }
    });
    tx();
    return due.length;
  }

  function journalCalendar(month: string): Record<string, number> {
    const rows = db
      .query<{ day: string; count: number }, [string]>(
        "SELECT day, COUNT(*) AS count FROM journal_entries WHERE day LIKE ? GROUP BY day",
      )
      .all(`${month}-%`);
    return Object.fromEntries(rows.map((row) => [row.day, row.count]));
  }

  function journalResponse(day: string, month: string): Response {
    const today = todayKey();
    migrateJournal(today);
    return jsonResponse({
      day,
      today,
      month,
      entries: listJournalEntries(day),
      calendar: journalCalendar(month),
    });
  }

  // Daily background cache. Only the fixed hosts below are contacted.
  let backgroundCache: { key: string; at: number; data: Background } | null = null;
  let backgroundInflight: { key: string; promise: Promise<Background | null> } | null = null;

  function backgroundSettings(): BackgroundSettings {
    const row = db.query<{ value: string }, []>("SELECT value FROM settings WHERE key = 'background'").get();
    if (!row) return { source: "bing", customUrl: "" };
    try {
      const parsed = JSON.parse(row.value) as { source?: unknown; customUrl?: unknown };
      const source = isBackgroundSource(parsed.source) ? parsed.source : "bing";
      const customUrl = typeof parsed.customUrl === "string" ? parsed.customUrl : "";
      return { source, customUrl };
    } catch {
      return { source: "bing", customUrl: "" };
    }
  }

  function saveBackgroundSettings(settings: BackgroundSettings): void {
    db.query(
      "INSERT INTO settings (key, value) VALUES ('background', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(JSON.stringify(settings));
  }

  function backgroundCachePaths(source: BackgroundSource, date: string) {
    const dir = join(backgroundDir, source);
    mkdirSync(dir, { recursive: true });
    return { dir, image: join(dir, `${date}.jpg`), meta: join(dir, `${date}.json`) };
  }

  function readCachedSource(source: BackgroundSource, date: string): Background | null {
    try {
      const paths = backgroundCachePaths(source, date);
      if (!existsSync(paths.image) || statSync(paths.image).size === 0 || !existsSync(paths.meta)) return null;
      const info = JSON.parse(readFileSync(paths.meta, "utf8")) as Background;
      return { ...info, imageUrl: `/api/background/image?d=${date}&src=${source}`, source };
    } catch {
      return null;
    }
  }

  function latestCachedBackground(): Background | null {
    try {
      const files = readdirSync(bingDir)
        .filter((name) => /^\d{8}\.json$/.test(name))
        .sort()
        .reverse();
      for (const file of files) {
        const info = JSON.parse(readFileSync(join(bingDir, file), "utf8")) as Background;
        const imagePath = join(bingDir, `${info.date}.jpg`);
        if (existsSync(imagePath) && statSync(imagePath).size > 0) {
          return { ...info, imageUrl: `/api/background/image?d=${info.date}`, source: "bing" };
        }
      }
      for (const source of ["wikimedia", "picsum", "wallhaven", "custom"] as const) {
        const dir = join(backgroundDir, source);
        if (!existsSync(dir)) continue;
        const cachedFiles = readdirSync(dir)
          .filter((name) => /^\d{8}\.json$/.test(name))
          .sort()
          .reverse();
        for (const file of cachedFiles) {
          const info = JSON.parse(readFileSync(join(dir, file), "utf8")) as Background;
          const imagePath = join(dir, `${info.date}.jpg`);
          if (existsSync(imagePath) && statSync(imagePath).size > 0) {
            return { ...info, imageUrl: `/api/background/image?d=${info.date}&src=${source}`, source };
          }
        }
      }
    } catch (error) {
      console.error("[speeddial] could not read cached background", error);
    }
    return null;
  }

  async function fetchImageSource(url: string, label: string): Promise<Uint8Array> {
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(20000),
      redirect: "follow",
      headers: { "User-Agent": "speeddial/1.0 (+self-hosted homepage)" },
    });
    if (!response.ok) throw new Error(`${label} returned ${response.status}`);
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) throw new Error(`${label} did not return an image`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > 20 * 1024 * 1024) throw new Error(`${label} image size is invalid`);
    return bytes;
  }

  async function storeBackground(source: BackgroundSource, date: string, bytes: Uint8Array, info: Background): Promise<Background> {
    const paths = backgroundCachePaths(source, date);
    await Bun.write(paths.image, bytes);
    await Bun.write(paths.meta, JSON.stringify(info));
    return info;
  }

  async function loadBing(): Promise<Background | null> {
    try {
      const apiUrl = `${BING_IMAGE_HOST}/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=${encodeURIComponent(bingMarket)}`;
      const apiRes = await fetchImpl(apiUrl, {
        signal: AbortSignal.timeout(8000),
        headers: { "User-Agent": "speeddial/1.0 (+self-hosted homepage)" },
      });
      if (!apiRes.ok) throw new Error(`Bing API returned ${apiRes.status}`);
      const payload = (await apiRes.json()) as {
        images?: Array<{ startdate?: string; url?: string; title?: string; copyright?: string; copyrightlink?: string }>;
      };
      const image = payload.images?.[0];
      if (!image?.url) throw new Error("Bing API returned no image.");

      const date = /^\d{8}$/.test(image.startdate ?? "") ? image.startdate! : utcDateKey(now());
      const imagePath = join(bingDir, `${date}.jpg`);
      if (!existsSync(imagePath) || statSync(imagePath).size === 0) {
        const imageRes = await fetchImpl(`${BING_IMAGE_HOST}${image.url}`, {
          signal: AbortSignal.timeout(15000),
          headers: { "User-Agent": "speeddial/1.0 (+self-hosted homepage)" },
        });
        if (!imageRes.ok) throw new Error(`Bing image returned ${imageRes.status}`);
        const contentType = imageRes.headers.get("content-type") ?? "";
        if (!contentType.startsWith("image/")) throw new Error("Bing image response is not an image.");
        const bytes = new Uint8Array(await imageRes.arrayBuffer());
        if (bytes.byteLength === 0 || bytes.byteLength > 20 * 1024 * 1024) throw new Error("Bing image size is invalid.");
        await Bun.write(imagePath, bytes);
      }

      const info: Background = {
        date,
        title: image.title ?? "Bing daily image",
        copyright: image.copyright ?? "",
        copyrightLink: image.copyrightlink ?? "https://www.bing.com",
        imageUrl: `/api/background/image?d=${date}`,
        source: "bing",
      };
      await Bun.write(join(bingDir, `${date}.json`), JSON.stringify(info));
      return info;
    } catch (error) {
      console.error("[speeddial] Bing background fetch failed:", error instanceof Error ? error.message : error);
      return latestCachedBackground();
    }
  }

  async function loadWikimedia(date: string): Promise<Background> {
    const year = date.slice(0, 4);
    const month = date.slice(4, 6);
    const day = date.slice(6, 8);
    const response = await fetchImpl(`https://api.wikimedia.org/feed/v1/wikipedia/en/featured/${year}/${month}/${day}`, {
      signal: AbortSignal.timeout(15000),
      headers: { "User-Agent": "speeddial/1.0 (+self-hosted homepage)" },
    });
    if (!response.ok) throw new Error(`Wikimedia feed returned ${response.status}`);
    const payload = (await response.json()) as {
      image?: {
        title?: string;
        thumbnail?: { source?: string };
        image?: { source?: string };
        file_page?: string;
        artist?: { text?: string };
        license?: { type?: string };
      };
    };
    const image = payload.image;
    const thumbnail = image?.thumbnail?.source;
    const sourceUrl = thumbnail ? thumbnail.replace(/\/\d+px-/, "/1920px-") : image?.image?.source;
    if (!sourceUrl) throw new Error("Wikimedia feed returned no image.");
    const bytes = await fetchImageSource(sourceUrl, "Wikimedia image");
    const info: Background = {
      date,
      title: (image?.title ?? "Wikimedia Picture of the Day").replace(/^File:/, "").replace(/_/g, " "),
      copyright: [image?.artist?.text, image?.license?.type].filter(Boolean).join(" · "),
      copyrightLink: image?.file_page ?? "https://commons.wikimedia.org/",
      imageUrl: `/api/background/image?d=${date}&src=wikimedia`,
      source: "wikimedia",
    };
    return storeBackground("wikimedia", date, bytes, info);
  }

  async function loadPicsum(date: string): Promise<Background> {
    const bytes = await fetchImageSource(`https://picsum.photos/seed/${date}/1920/1080`, "Picsum");
    const info: Background = {
      date,
      title: "Lorem Picsum daily",
      copyright: "Lorem Picsum · photos from Unsplash",
      copyrightLink: "https://picsum.photos/",
      imageUrl: `/api/background/image?d=${date}&src=picsum`,
      source: "picsum",
    };
    return storeBackground("picsum", date, bytes, info);
  }

  async function loadWallhaven(date: string): Promise<Background> {
    const response = await fetchImpl(
      "https://wallhaven.cc/api/v1/search?sorting=toplist&atleast=1920x1080&ratios=16x9&page=1",
      {
        signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": "speeddial/1.0 (+self-hosted homepage)" },
      },
    );
    if (!response.ok) throw new Error(`Wallhaven API returned ${response.status}`);
    const payload = (await response.json()) as {
      data?: Array<{
        path?: string;
        url?: string;
        short_url?: string;
        resolution?: string;
        uploader?: { username?: string };
      }>;
    };
    const items = (payload.data ?? []).filter((item) => item.path);
    if (items.length === 0) throw new Error("Wallhaven returned no wallpapers.");
    const item = items[hashString(date) % items.length]!;
    const bytes = await fetchImageSource(item.path!, "Wallhaven image");
    const info: Background = {
      date,
      title: `Wallhaven wallpaper${item.resolution ? ` · ${item.resolution}` : ""}`,
      copyright: item.uploader?.username ? `Wallhaven · ${item.uploader.username}` : "Wallhaven",
      copyrightLink: item.url ?? item.short_url ?? "https://wallhaven.cc/",
      imageUrl: `/api/background/image?d=${date}&src=wallhaven`,
      source: "wallhaven",
    };
    return storeBackground("wallhaven", date, bytes, info);
  }

  async function loadCustom(customUrl: string, date: string): Promise<Background> {
    if (customUrl.startsWith("/uploads/")) {
      const name = customUrl.slice("/uploads/".length);
      if (!/^[A-Za-z0-9_-]+\.(png|jpg|jpeg|webp|gif|avif)$/.test(name) || !existsSync(join(uploadsDir, name))) {
        throw new Error("Custom background image not found.");
      }
      return {
        date,
        title: "Custom background",
        copyright: "Uploaded image",
        copyrightLink: customUrl,
        imageUrl: customUrl,
        source: "custom",
      };
    }
    const bytes = await fetchImageSource(customUrl, "Custom background");
    const info: Background = {
      date,
      title: "Custom background",
      copyright: customUrl,
      copyrightLink: customUrl,
      imageUrl: `/api/background/image?d=${date}&src=custom`,
      source: "custom",
    };
    return storeBackground("custom", date, bytes, info);
  }

  async function loadDailyBackground(source: BackgroundSource, settings: BackgroundSettings): Promise<Background | null> {
    if (source === "bing") return loadBing();
    const date = utcDateKey(now());
    if (source === "custom") {
      if (!settings.customUrl) return null;
      if (settings.customUrl.startsWith("/uploads/")) return loadCustom(settings.customUrl, date);
      return readCachedSource("custom", date) ?? loadCustom(settings.customUrl, date);
    }
    const cached = readCachedSource(source, date);
    if (cached) return cached;
    if (source === "wikimedia") return loadWikimedia(date);
    if (source === "picsum") return loadPicsum(date);
    return loadWallhaven(date);
  }

  async function ensureBackground(): Promise<Background | null> {
    const settings = backgroundSettings();
    const key = `${settings.source}:${utcDateKey(now())}:${settings.customUrl}`;
    if (backgroundCache && backgroundCache.key === key && Date.now() - backgroundCache.at < BING_REFRESH_MS) {
      return backgroundCache.data;
    }
    if (backgroundInflight && backgroundInflight.key === key) return backgroundInflight.promise;
    const promise = (async () => {
      let data: Background | null = null;
      try {
        data = await loadDailyBackground(settings.source, settings);
      } catch (error) {
        console.error(
          `[speeddial] ${settings.source} background fetch failed:`,
          error instanceof Error ? error.message : error,
        );
      }
      if (!data && settings.source !== "bing") {
        data = await loadBing();
      }
      if (!data) data = latestCachedBackground();
      if (data) backgroundCache = { key, at: Date.now(), data };
      return data;
    })();
    backgroundInflight = { key, promise };
    try {
      return await promise;
    } finally {
      if (backgroundInflight?.key === key) backgroundInflight = null;
    }
  }

  async function handleBackgroundImage(url: URL): Promise<Response> {
    let date = url.searchParams.get("d");
    const sourceParam = url.searchParams.get("src");
    if (date !== null && !/^\d{8}$/.test(date)) throw new HttpError(400, "Invalid background date.");
    if (sourceParam !== null && !isBackgroundSource(sourceParam)) throw new HttpError(400, "Invalid background source.");
    let source: BackgroundSource = sourceParam ?? "bing";
    if (!date) {
      const info = await ensureBackground();
      if (!info) throw new HttpError(404, "No background image is available.");
      date = info.date;
      if (sourceParam === null) source = info.source;
    }
    const path = source === "bing" ? join(bingDir, `${date}.jpg`) : backgroundCachePaths(source, date).image;
    if (!existsSync(path)) throw new HttpError(404, "Background image not found.");
    return withHeaders(
      new Response(Bun.file(path), {
        headers: {
          "Content-Type": "image/jpeg",
          "Cache-Control": "public, max-age=3600",
        },
      }),
    );
  }

  function findScreenshotBrowser(): string | null {
    const configured = process.env.SCREENSHOT_BROWSER?.trim();
    if (configured) return Bun.which(configured) ?? null;
    for (const name of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) {
      const found = Bun.which(name);
      if (found) return found;
    }
    return null;
  }

  function isPrivateHost(hostname: string): boolean {
    const host = hostname.toLowerCase();
    return (
      host === "localhost" ||
      host === "::1" ||
      host === "0.0.0.0" ||
      host.endsWith(".local") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    );
  }

  async function captureWithBrowser(browser: string, rawUrl: string, output: string): Promise<void> {
    const profileDir = mkdtempSync(join(tmpdir(), "speeddial-shot-"));
    try {
      const proc = Bun.spawn(
        [
          browser,
          "--headless=new",
          "--no-sandbox",
          "--disable-gpu",
          "--disable-dev-shm-usage",
          "--hide-scrollbars",
          "--ignore-certificate-errors",
          "--force-device-scale-factor=1",
          "--window-size=512,384",
          "--virtual-time-budget=4000",
          `--user-data-dir=${profileDir}`,
          `--screenshot=${output}`,
          rawUrl,
        ],
        { stdout: "ignore", stderr: "ignore" },
      );
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        proc.kill();
      }, 20000);
      const code = await proc.exited;
      clearTimeout(timer);
      if (timedOut) throw new HttpError(504, "The page screenshot timed out.");
      if (code !== 0 || !existsSync(output) || statSync(output).size === 0) {
        throw new HttpError(502, "Could not capture the page screenshot.");
      }
    } finally {
      rmSync(profileDir, { recursive: true, force: true });
    }
  }

  async function captureWithService(rawUrl: string, output: string): Promise<void> {
    const endpoint = new URL("https://api.microlink.io/");
    endpoint.searchParams.set("url", rawUrl);
    endpoint.searchParams.set("screenshot", "true");
    endpoint.searchParams.set("meta", "false");
    endpoint.searchParams.set("embed", "screenshot.url");
    endpoint.searchParams.set("viewport.width", "256");
    endpoint.searchParams.set("viewport.height", "256");
    let response: Response;
    try {
      response = await fetch(endpoint, {
        headers: { "User-Agent": "speeddial-homepage/1.0" },
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw new HttpError(502, "The screenshot service is unavailable.");
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !contentType.startsWith("image/")) {
      throw new HttpError(502, "The screenshot service could not capture this page.");
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > 5 * 1024 * 1024) {
      throw new HttpError(502, "The screenshot service returned an invalid image.");
    }
    await Bun.write(output, bytes);
  }

  async function capturePageScreenshot(rawUrl: string): Promise<string> {
    const browser = findScreenshotBrowser();
    if (!browser && isPrivateHost(new URL(rawUrl).hostname)) {
      throw new HttpError(400, "Local network pages need the local screenshot browser. Upload an icon instead.");
    }
    const hash = createHash("sha256").update(rawUrl).digest("hex").slice(0, 24);
    const name = `shot-${hash}.png`;
    const output = join(uploadsDir, name);
    if (browser) await captureWithBrowser(browser, rawUrl, output);
    else await captureWithService(rawUrl, output);
    return `/uploads/${name}?v=${Date.now()}`;
  }

  async function handleUpload(req: Request): Promise<Response> {
    const length = Number(req.headers.get("content-length") ?? 0);
    if (length > MAX_UPLOAD_BYTES + 1024 * 1024) throw new HttpError(413, "Image is too large.");
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new HttpError(400, "Upload must be multipart form data.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose an image file.");
    if (file.size === 0) throw new HttpError(400, "The image file is empty.");
    if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, "Image must be at most 5 MB.");
    const extension = UPLOAD_TYPES[file.type];
    if (!extension) throw new HttpError(415, "Use a PNG, JPEG, WebP, GIF, or AVIF image.");

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) throw new HttpError(413, "Image must be at most 5 MB.");
    const name = `${crypto.randomUUID()}.${extension}`;
    await Bun.write(join(uploadsDir, name), bytes);
    return jsonResponse({ url: `/uploads/${name}` }, 201);
  }

  function handleUploadFile(name: string): Response {
    if (!/^[A-Za-z0-9_-]+\.(png|jpg|jpeg|webp|gif|avif)$/.test(name)) throw new HttpError(404, "Image not found.");
    const path = join(uploadsDir, name);
    if (!existsSync(path)) throw new HttpError(404, "Image not found.");
    const extension = name.split(".").pop() ?? "";
    return withHeaders(
      new Response(Bun.file(path), {
        headers: {
          "Content-Type": MIME_TYPES[extension] ?? "application/octet-stream",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      }),
    );
  }

  async function handleStatic(pathname: string): Promise<Response | null> {
    if (!distDir || !existsSync(distDir)) return null;
    const decoded = (() => {
      try {
        return decodeURIComponent(pathname);
      } catch {
        return "/";
      }
    })();
    const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
    const candidate = resolve(distDir, relative);
    if (!candidate.startsWith(distDir + sep) && candidate !== distDir) return null;
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      const extension = candidate.split(".").pop() ?? "";
      const file = Bun.file(candidate);
      const immutable = decoded.startsWith("/assets/");
      return withHeaders(
        new Response(file, {
          headers: {
            "Content-Type": MIME_TYPES[extension] ?? "application/octet-stream",
            "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
          },
        }),
      );
    }
    if (relative.includes(".")) return null;
    const index = join(distDir, "index.html");
    if (!existsSync(index)) return null;
    return withHeaders(
      new Response(Bun.file(index), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" },
      }),
    );
  }

  async function route(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const pathname = url.pathname;
    const method = req.method.toUpperCase();

    if (pathname === "/api/health" && method === "GET") {
      return jsonResponse({ ok: true, service: "speeddial" });
    }

    if (pathname === "/api/state" && method === "GET") {
      return stateResponse();
    }

    if (pathname === "/api/background" && method === "GET") {
      const info = await ensureBackground();
      return jsonResponse(info ?? { imageUrl: null });
    }

    if (pathname === "/api/background/settings" && method === "GET") {
      return jsonResponse(backgroundSettings());
    }

    if (pathname === "/api/background/settings" && method === "PUT") {
      const body = await readJson(req);
      const settings = parseBackgroundSettings(body);
      saveBackgroundSettings(settings);
      backgroundCache = null;
      backgroundInflight = null;
      if (settings.source === "custom") {
        rmSync(join(backgroundDir, "custom"), { recursive: true, force: true });
      }
      return jsonResponse(settings);
    }

    if (pathname === "/api/background/image" && method === "GET") {
      return handleBackgroundImage(url);
    }

    if (pathname === "/api/screenshot" && method === "POST") {
      const body = await readJson(req);
      const rawUrl = requireText(body.url, "URL", 2048);
      const normalized = normalizeUrl(rawUrl);
      if (!normalized || !/^https?:\/\//i.test(normalized)) {
        throw new HttpError(400, "URL must use http or https.");
      }
      return jsonResponse({ url: await capturePageScreenshot(normalized) });
    }

    if (pathname === "/api/uploads" && method === "POST") {
      return handleUpload(req);
    }

    if (pathname.startsWith("/uploads/") && method === "GET") {
      return handleUploadFile(pathname.slice("/uploads/".length));
    }

    if (pathname === "/api/pages" && method === "POST") {
      const body = await readJson(req);
      const name = requireText(body.name, "Page name", 80);
      insertPage(name, nextPagePosition());
      return stateResponse();
    }

    const pageMatch = pathname.match(/^\/api\/pages\/([^/]+)$/);
    if (pageMatch) {
      const pageId = pageMatch[1]!;
      if (method === "PATCH") {
        requirePage(pageId);
        const body = await readJson(req);
        const name = requireText(body.name, "Page name", 80);
        db.query("UPDATE pages SET name = ? WHERE id = ?").run(name, pageId);
        return stateResponse();
      }
      if (method === "DELETE") {
        requirePage(pageId);
        const count = db.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM pages").get()?.count ?? 0;
        if (count <= 1) throw new HttpError(409, "Keep at least one page.");
        db.query("DELETE FROM pages WHERE id = ?").run(pageId);
        return stateResponse();
      }
    }

    const pageSectionsMatch = pathname.match(/^\/api\/pages\/([^/]+)\/sections$/);
    if (pageSectionsMatch && method === "POST") {
      const pageId = pageSectionsMatch[1]!;
      requirePage(pageId);
      const body = await readJson(req);
      const title = requireText(body.title, "Section title", 80);
      insertSection(pageId, title, nextSectionPosition(pageId));
      return stateResponse();
    }

    if (pathname === "/api/sections/move" && method === "POST") {
      const body = await readJson(req);
      if (typeof body.sectionId !== "string") {
        throw new HttpError(400, "sectionId is required.");
      }
      if (typeof body.position !== "number" || !Number.isFinite(body.position)) {
        throw new HttpError(400, "position must be a number.");
      }
      moveSection(body.sectionId, body.position);
      return stateResponse();
    }

    const sectionMatch = pathname.match(/^\/api\/sections\/([^/]+)$/);
    if (sectionMatch) {
      const sectionId = sectionMatch[1]!;
      if (method === "PATCH") {
        const existing = requireSection(sectionId);
        const body = await readJson(req);
        if (body.title === undefined && body.layout === undefined) {
          throw new HttpError(400, "Send a title or a layout.");
        }
        const title = body.title === undefined ? existing.title : requireText(body.title, "Section title", 80);
        const layout = body.layout === undefined ? (existing.layout === "stack" ? "stack" : "tile") : parseLayout(body.layout);
        db.query("UPDATE sections SET title = ?, layout = ? WHERE id = ?").run(title, layout, sectionId);
        return stateResponse();
      }
      if (method === "DELETE") {
        requireSection(sectionId);
        db.query("DELETE FROM sections WHERE id = ?").run(sectionId);
        return stateResponse();
      }
    }

    const sectionLinksMatch = pathname.match(/^\/api\/sections\/([^/]+)\/links$/);
    if (sectionLinksMatch && method === "POST") {
      const sectionId = sectionLinksMatch[1]!;
      requireSection(sectionId);
      const body = await readJson(req);
      const fields = parseLinkFields(body);
      insertLink(sectionId, fields, nextLinkPosition(sectionId));
      return stateResponse();
    }

    if (pathname === "/api/links/move" && method === "POST") {
      const body = await readJson(req);
      if (typeof body.linkId !== "string" || typeof body.sectionId !== "string") {
        throw new HttpError(400, "linkId and sectionId are required.");
      }
      if (typeof body.position !== "number" || !Number.isFinite(body.position)) {
        throw new HttpError(400, "position must be a number.");
      }
      moveLink(body.linkId, body.sectionId, body.position);
      return stateResponse();
    }

    const linkMatch = pathname.match(/^\/api\/links\/([^/]+)$/);
    if (linkMatch) {
      const linkId = linkMatch[1]!;
      if (method === "PATCH") {
        const existing = requireLink(linkId);
        const body = await readJson(req);
        const fields = parseLinkFields(body);
        const targetSectionId =
          typeof body.sectionId === "string" && body.sectionId !== existing.section_id ? body.sectionId : existing.section_id;
        if (targetSectionId !== existing.section_id) {
          requireSection(targetSectionId);
          const position = nextLinkPosition(targetSectionId);
          db.query(
            "UPDATE links SET title = ?, url = ?, icon = ?, thumbnail = ?, color = ?, section_id = ?, position = ? WHERE id = ?",
          ).run(fields.title, fields.url, fields.icon, fields.thumbnail, fields.color, targetSectionId, position, linkId);
        } else {
          db.query("UPDATE links SET title = ?, url = ?, icon = ?, thumbnail = ?, color = ? WHERE id = ?").run(
            fields.title,
            fields.url,
            fields.icon,
            fields.thumbnail,
            fields.color,
            linkId,
          );
        }
        return stateResponse();
      }
      if (method === "DELETE") {
        requireLink(linkId);
        db.query("DELETE FROM links WHERE id = ?").run(linkId);
        return stateResponse();
      }
    }

    if (pathname === "/api/todo" && method === "GET") {
      const today = todayKey();
      const dayParam = url.searchParams.get("day");
      const day = dayParam ? parseDateKey(dayParam, "day") : today;
      const monthParam = url.searchParams.get("month");
      const month = monthParam ? parseMonthKey(monthParam) : day.slice(0, 7);
      return journalResponse(day, month);
    }

    if (pathname === "/api/todo" && method === "POST") {
      const body = await readJson(req);
      const kind = body.kind === undefined ? "task" : parseJournalKind(body.kind);
      const text = requireText(body.text, "Text", 500);
      const day = body.day === undefined ? todayKey() : parseDateKey(body.day, "day");
      const status = body.status === undefined ? "open" : parseJournalStatus(body.status);
      if (kind !== "task" && status !== "open") throw new HttpError(400, "Only tasks can have a status.");
      const entry = insertJournalEntry({ kind, text, status, day });
      return jsonResponse({ entry }, 201);
    }

    if (pathname === "/api/todo/migrate" && method === "POST") {
      const today = todayKey();
      const migrated = migrateJournal(today);
      return jsonResponse({ today, migrated, entries: listJournalEntries(today) });
    }

    const todoMatch = pathname.match(/^\/api\/todo\/([^/]+)$/);
    if (todoMatch) {
      const entryId = todoMatch[1]!;
      if (method === "PATCH") {
        const existing = requireJournalEntry(entryId);
        const body = await readJson(req);
        if (body.text === undefined && body.kind === undefined && body.status === undefined && body.day === undefined) {
          throw new HttpError(400, "Send text, kind, status, or day.");
        }
        const kind = body.kind === undefined ? existing.kind : parseJournalKind(body.kind);
        const text = body.text === undefined ? existing.text : requireText(body.text, "Text", 500);
        const day = body.day === undefined ? existing.day : parseDateKey(body.day, "day");
        let status: JournalStatus;
        if (kind !== "task") {
          status = "open";
        } else if (body.status === undefined) {
          status = existing.status;
        } else {
          status = parseJournalStatus(body.status);
        }
        const position = day === existing.day ? existing.position : nextJournalPosition(day);
        db.query(
          "UPDATE journal_entries SET kind = ?, text = ?, status = ?, day = ?, position = ?, updated_at = ? WHERE id = ?",
        ).run(kind, text, status, day, position, now().getTime(), entryId);
        return jsonResponse({ entry: requireJournalEntry(entryId) });
      }
      if (method === "DELETE") {
        requireJournalEntry(entryId);
        db.query("DELETE FROM journal_entries WHERE id = ?").run(entryId);
        return jsonResponse({ ok: true });
      }
    }

    if (pathname.startsWith("/api/")) {
      return jsonResponse({ error: "Not found." }, 404);
    }

    if (method === "GET" || method === "HEAD") {
      const staticResponse = await handleStatic(pathname);
      if (staticResponse) return staticResponse;
    }

    return jsonResponse({ error: "Not found." }, 404);
  }

  async function fetchHandler(req: Request): Promise<Response> {
    try {
      return await route(req);
    } catch (error) {
      return errorResponse(error);
    }
  }

  return {
    fetch: fetchHandler,
    close: () => db.close(),
    getState,
  };
}
