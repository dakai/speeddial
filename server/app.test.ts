import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp, normalizeUrl, type App, type AppOptions, type JournalEntry } from "./app.ts";

let dataDir: string;
let app: App;

function makeApp(overrides: Partial<AppOptions> = {}) {
  return createApp({ dataDir, distDir: join(dataDir, "missing-dist"), ...overrides });
}

async function call(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (init.body && typeof init.body === "string" && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return app.fetch(new Request(`http://localhost${path}`, { ...init, headers }));
}

type StateResponse = {
  state: {
    pages: Array<{
      id: string;
      name: string;
      sections: Array<{
        id: string;
        title: string;
        layout: string;
        links: Array<{ id: string; title: string; url: string; icon: string }>;
      }>;
    }>;
  };
};

async function state(): Promise<StateResponse> {
  const res = await call("/api/state");
  expect(res.status).toBe(200);
  return (await res.json()) as StateResponse;
}

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "speeddial-test-"));
  app = makeApp();
});

afterEach(() => {
  app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe("state and CRUD", () => {
  test("seeds a home page with sections and links", async () => {
    const { state: s } = await state();
    expect(s.pages).toHaveLength(1);
    expect(s.pages[0]!.name).toBe("Home");
    expect(s.pages[0]!.sections.length).toBeGreaterThanOrEqual(2);
    expect(s.pages[0]!.sections[0]!.links.length).toBeGreaterThan(0);
  });

  test("seeds Dashboard Icons logos and accepts a CDN icon URL", async () => {
    let { state: s } = await state();
    const home = s.pages[0]!;
    const byTitle = new Map(home.sections.flatMap((section) => section.links).map((link) => [link.title, link.icon]));
    expect(byTitle.get("Jellyfin")).toBe("https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/jellyfin.svg");
    expect(byTitle.get("Kavita")).toContain("kavita.svg");
    expect(byTitle.get("Jackett")).toContain("jackett-light.svg");
    expect(byTitle.get("GitHub")).toContain("github-light.svg");
    expect(byTitle.get("AriaNg")).toBe("⬇️");

    const res = await call(`/api/sections/${home.sections[0]!.id}/links`, {
      method: "POST",
      body: JSON.stringify({
        title: "Pi-hole",
        url: "http://192.168.10.207:8053/admin",
        icon: "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/pi-hole.svg",
      }),
    });
    expect(res.status).toBe(200);
    s = (await res.json()).state as typeof s;
    expect(s.pages[0]!.sections[0]!.links.find((link) => link.title === "Pi-hole")!.icon).toBe(
      "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/pi-hole.svg",
    );
  });

  test("creates, renames, and deletes pages while keeping one page", async () => {
    let res = await call("/api/pages", { method: "POST", body: JSON.stringify({ name: "Work" }) });
    expect(res.status).toBe(200);
    let s = (await res.json()) as { state: { pages: Array<{ id: string; name: string }> } };
    const work = s.state.pages.find((page) => page.name === "Work");
    expect(work).toBeDefined();

    res = await call(`/api/pages/${work!.id}`, { method: "PATCH", body: JSON.stringify({ name: "Projects" }) });
    s = (await res.json()) as typeof s;
    expect(s.state.pages.some((page) => page.name === "Projects")).toBe(true);

    res = await call(`/api/pages/${work!.id}`, { method: "DELETE" });
    expect(res.status).toBe(200);
    s = (await res.json()) as typeof s;
    expect(s.state.pages).toHaveLength(1);

    res = await call(`/api/pages/${s.state.pages[0]!.id}`, { method: "DELETE" });
    expect(res.status).toBe(409);
  });

  test("creates sections and links, moves a link, and deletes a section", async () => {
    let res = await call("/api/pages", { method: "POST", body: JSON.stringify({ name: "Work" }) });
    let s = (await res.json()) as StateResponse;
    const page = s.state.pages.find((p) => p.name === "Work")!;

    res = await call(`/api/pages/${page.id}/sections`, {
      method: "POST",
      body: JSON.stringify({ title: "Docs" }),
    });
    s = (await res.json()) as typeof s;
    const section = s.state.pages.find((p) => p.id === page.id)!.sections[0]!;
    expect(section.title).toBe("Docs");

    res = await call(`/api/sections/${section.id}/links`, {
      method: "POST",
      body: JSON.stringify({
        title: "Example",
        url: "example.com/path",
        icon: "🔗",
        color: "#3b82f6",
      }),
    });
    s = (await res.json()) as typeof s;
    const link = s.state.pages.find((p) => p.id === page.id)!.sections[0]!.links[0]!;
    expect(link.url).toBe("https://example.com/path");

    res = await call(`/api/links/${link.id}`, {
      method: "PATCH",
      body: JSON.stringify({ title: "Renamed", url: "https://example.org", icon: "", thumbnail: "", color: "" }),
    });
    expect(res.status).toBe(200);
    s = (await res.json()) as typeof s;
    expect(s.state.pages.find((p) => p.id === page.id)!.sections[0]!.links[0]!.title).toBe("Renamed");

    res = await call(`/api/pages/${page.id}/sections`, {
      method: "POST",
      body: JSON.stringify({ title: "Archive" }),
    });
    s = (await res.json()) as typeof s;
    const sections = s.state.pages.find((p) => p.id === page.id)!.sections;
    const archive = sections[1]!;

    res = await call(`/api/links/${link.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        title: "Moved",
        url: "https://example.org",
        icon: "",
        thumbnail: "",
        color: "",
        sectionId: archive.id,
      }),
    });
    expect(res.status).toBe(200);
    s = (await res.json()) as typeof s;
    expect(s.state.pages.find((p) => p.id === page.id)!.sections[0]!.links).toHaveLength(0);
    expect(s.state.pages.find((p) => p.id === page.id)!.sections[1]!.links[0]!.title).toBe("Moved");

    res = await call(`/api/sections/${archive.id}`, { method: "DELETE" });
    expect(res.status).toBe(200);
    s = (await res.json()) as typeof s;
    expect(s.state.pages.find((p) => p.id === page.id)!.sections).toHaveLength(1);

    res = await call(`/api/sections/${section.id}`, { method: "DELETE" });
    expect(res.status).toBe(200);
    s = (await res.json()) as typeof s;
    expect(s.state.pages.find((p) => p.id === page.id)!.sections).toHaveLength(0);
  });

  test("updates a section layout and title together or separately", async () => {
    const initial = await state();
    const section = initial.state.pages[0]!.sections[0]!;
    expect(section.layout).toBe("tile");

    let res = await call(`/api/sections/${section.id}`, { method: "PATCH", body: JSON.stringify({ layout: "stack" }) });
    expect(res.status).toBe(200);
    let s = (await res.json()) as StateResponse;
    expect(s.state.pages[0]!.sections[0]!.layout).toBe("stack");
    expect(s.state.pages[0]!.sections[0]!.title).toBe(section.title);

    res = await call(`/api/sections/${section.id}`, { method: "PATCH", body: JSON.stringify({ title: "Renamed" }) });
    expect(res.status).toBe(200);
    s = (await res.json()) as typeof s;
    expect(s.state.pages[0]!.sections[0]!.layout).toBe("stack");
    expect(s.state.pages[0]!.sections[0]!.title).toBe("Renamed");

    res = await call(`/api/sections/${section.id}`, { method: "PATCH", body: JSON.stringify({ layout: "grid" }) });
    expect(res.status).toBe(400);

    res = await call(`/api/sections/${section.id}`, { method: "PATCH", body: JSON.stringify({}) });
    expect(res.status).toBe(400);
  });

  test("reorders sections within a page", async () => {
    const initial = await state();
    const home = initial.state.pages[0]!;
    const first = home.sections[0]!;
    const second = home.sections[1]!;

    let res = await call("/api/sections/move", {
      method: "POST",
      body: JSON.stringify({ sectionId: first.id, position: 1 }),
    });
    expect(res.status).toBe(200);
    let s = (await res.json()) as StateResponse;
    expect(s.state.pages[0]!.sections.map((section) => section.title)).toEqual([second.title, first.title]);

    res = await call("/api/sections/move", {
      method: "POST",
      body: JSON.stringify({ sectionId: first.id, position: 0 }),
    });
    expect(res.status).toBe(200);
    s = (await res.json()) as StateResponse;
    expect(s.state.pages[0]!.sections.map((section) => section.title)).toEqual([first.title, second.title]);

    res = await call("/api/sections/move", {
      method: "POST",
      body: JSON.stringify({ sectionId: first.id, position: "bad" }),
    });
    expect(res.status).toBe(400);

    res = await call("/api/sections/move", {
      method: "POST",
      body: JSON.stringify({ sectionId: "missing", position: 0 }),
    });
    expect(res.status).toBe(404);
  });

  test("reorders links within a section and moves a link across sections", async () => {
    const initial = await state();
    const home = initial.state.pages[0]!;
    const nas = home.sections[0]!;
    const everyday = home.sections[1]!;
    const first = nas.links[0]!;
    const second = nas.links[1]!;
    const third = nas.links[2]!;

    let res = await call("/api/links/move", {
      method: "POST",
      body: JSON.stringify({ linkId: third.id, sectionId: nas.id, position: 0 }),
    });
    expect(res.status).toBe(200);
    let s = (await res.json()) as StateResponse;
    expect(s.state.pages[0]!.sections[0]!.links.map((link) => link.title).slice(0, 3)).toEqual([
      third.title,
      first.title,
      second.title,
    ]);

    res = await call("/api/links/move", {
      method: "POST",
      body: JSON.stringify({ linkId: second.id, sectionId: everyday.id, position: 1 }),
    });
    expect(res.status).toBe(200);
    s = (await res.json()) as typeof s;
    expect(s.state.pages[0]!.sections[0]!.links.map((link) => link.title)).not.toContain(second.title);
    expect(s.state.pages[0]!.sections[1]!.links.map((link) => link.title)[1]).toBe(second.title);
    expect(s.state.pages[0]!.sections[1]!.links).toHaveLength(everyday.links.length + 1);

    res = await call("/api/links/move", {
      method: "POST",
      body: JSON.stringify({ linkId: second.id, sectionId: nas.id, position: "bad" }),
    });
    expect(res.status).toBe(400);

    res = await call("/api/links/move", {
      method: "POST",
      body: JSON.stringify({ linkId: "missing", sectionId: nas.id, position: 0 }),
    });
    expect(res.status).toBe(404);
  });

  test("rejects unsafe URLs, scripts, and bad colors", async () => {
    const { state: s } = await state();
    const section = s.pages[0]!.sections[0]!;

    for (const body of [
      { title: "X", url: "javascript:alert(1)" },
      { title: "X", url: "data:text/html,hi" },
      { title: "X", url: "https://example.com", thumbnail: "javascript:alert(1)" },
      { title: "X", url: "https://example.com", color: "red" },
    ]) {
      const res = await call(`/api/sections/${section.id}/links`, { method: "POST", body: JSON.stringify(body) });
      expect(res.status).toBe(400);
    }
  });

  test("normalizes URLs", () => {
    expect(normalizeUrl("example.com")).toBe("https://example.com/");
    expect(normalizeUrl("http://192.168.10.207:30013")).toBe("http://192.168.10.207:30013/");
    expect(normalizeUrl("mailto:me@example.com")).toBe("mailto:me@example.com");
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("file:///etc/passwd")).toBeNull();
  });
});

describe("uploads and background", () => {
  test("accepts a PNG upload and serves it back", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const form = new FormData();
    form.append("file", new File([png], "dot.png", { type: "image/png" }));
    const res = await call("/api/uploads", { method: "POST", body: form });
    expect(res.status).toBe(201);
    const { url } = (await res.json()) as { url: string };
    expect(url).toMatch(/^\/uploads\/[a-f0-9-]+\.png$/);

    const image = await call(url);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(png);
  });

  test("rejects non-image uploads", async () => {
    const form = new FormData();
    form.append("file", new File(["<svg></svg>"], "x.svg", { type: "image/svg+xml" }));
    const res = await call("/api/uploads", { method: "POST", body: form });
    expect(res.status).toBe(415);
  });

  test("fetches and caches the Bing daily image", async () => {
    const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const calls: string[] = [];
    const fakeFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("HPImageArchive")) {
        return new Response(
          JSON.stringify({
            images: [
              {
                startdate: "20261231",
                url: "/th?id=OHR.Test_1920x1080.jpg",
                title: "Test title",
                copyright: "Test copyright",
                copyrightlink: "https://www.bing.com/search?q=test",
              },
            ],
          }),
          { headers: { "content-type": "application/json" } },
        );
      }
      return new Response(imageBytes, { headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch;

    app.close();
    app = makeApp({ fetchImpl: fakeFetch, now: () => new Date("2026-12-31T12:00:00Z") });

    const res = await call("/api/background");
    expect(res.status).toBe(200);
    const info = (await res.json()) as { date: string; imageUrl: string; title: string };
    expect(info.date).toBe("20261231");
    expect(info.title).toBe("Test title");
    expect(info.imageUrl).toBe("/api/background/image?d=20261231");

    const image = await call(info.imageUrl);
    expect(image.status).toBe(200);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(imageBytes);

    await call("/api/background");
    expect(calls.filter((url) => url.includes("HPImageArchive"))).toHaveLength(1);
  });

  test("saves background settings and rejects invalid values", async () => {
    let res = await call("/api/background/settings");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ source: "bing", customUrl: "" });

    for (const body of [
      { source: "unknown" },
      { source: "custom" },
      { source: "custom", customUrl: "/uploads/../secret.jpg" },
      { source: "custom", customUrl: "javascript:alert(1)" },
    ]) {
      res = await call("/api/background/settings", { method: "PUT", body: JSON.stringify(body) });
      expect(res.status).toBe(400);
    }

    res = await call("/api/background/settings", { method: "PUT", body: JSON.stringify({ source: "picsum" }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ source: "picsum", customUrl: "" });
    res = await call("/api/background/settings");
    expect(await res.json()).toEqual({ source: "picsum", customUrl: "" });
  });

  test("loads the Picsum daily background and serves it from cache", async () => {
    const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const calls: string[] = [];
    const fakeFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      return new Response(imageBytes, { headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch;
    app.close();
    app = makeApp({ fetchImpl: fakeFetch, now: () => new Date("2026-12-31T12:00:00Z") });

    await call("/api/background/settings", { method: "PUT", body: JSON.stringify({ source: "picsum" }) });
    const res = await call("/api/background");
    expect(res.status).toBe(200);
    const info = (await res.json()) as { imageUrl: string; source: string; date: string };
    expect(info.imageUrl).toBe("/api/background/image?d=20261231&src=picsum");
    expect(info.source).toBe("picsum");
    expect(info.date).toBe("20261231");
    expect(calls.some((url) => url.startsWith("https://picsum.photos/seed/20261231/"))).toBe(true);

    const image = await call(info.imageUrl);
    expect(image.status).toBe(200);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(imageBytes);
    const fetchCount = calls.length;
    await call("/api/background");
    expect(calls).toHaveLength(fetchCount);

    // Settings and the cached image survive a restart.
    app.close();
    app = makeApp({ fetchImpl: fakeFetch, now: () => new Date("2026-12-31T12:00:00Z") });
    expect(await (await call("/api/background/settings")).json()).toEqual({ source: "picsum", customUrl: "" });
    const afterRestart = (await (await call("/api/background")).json()) as { imageUrl: string };
    expect(afterRestart.imageUrl).toBe("/api/background/image?d=20261231&src=picsum");
    expect(calls).toHaveLength(fetchCount);
  });

  test("loads the Wikimedia picture of the day at 1920px", async () => {
    const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const calls: string[] = [];
    const fakeFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("api.wikimedia.org/feed")) {
        return new Response(
          JSON.stringify({
            image: {
              title: "File:Example_bird.jpg",
              thumbnail: { source: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/aa/Example.jpg/960px-Example.jpg" },
              file_page: "https://commons.wikimedia.org/wiki/File:Example_bird.jpg",
              artist: { text: "Jane Doe" },
              license: { type: "CC BY-SA 4.0" },
            },
          }),
          { headers: { "content-type": "application/json" } },
        );
      }
      return new Response(imageBytes, { headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch;
    app.close();
    app = makeApp({ fetchImpl: fakeFetch, now: () => new Date("2026-12-31T12:00:00Z") });

    await call("/api/background/settings", { method: "PUT", body: JSON.stringify({ source: "wikimedia" }) });
    const info = (await (await call("/api/background")).json()) as {
      imageUrl: string;
      title: string;
      copyright: string;
      source: string;
    };
    expect(info.imageUrl).toBe("/api/background/image?d=20261231&src=wikimedia");
    expect(info.title).toBe("Example bird.jpg");
    expect(info.copyright).toBe("Jane Doe · CC BY-SA 4.0");
    expect(calls.some((url) => url.includes("/1920px-Example.jpg"))).toBe(true);
  });

  test("uses an uploaded image as the custom background", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const form = new FormData();
    form.append("file", new File([png], "bg.png", { type: "image/png" }));
    const uploaded = (await (await call("/api/uploads", { method: "POST", body: form })).json()) as { url: string };

    let res = await call("/api/background/settings", {
      method: "PUT",
      body: JSON.stringify({ source: "custom", customUrl: uploaded.url }),
    });
    expect(res.status).toBe(200);
    const info = (await (await call("/api/background")).json()) as { imageUrl: string; source: string };
    expect(info.imageUrl).toBe(uploaded.url);
    expect(info.source).toBe("custom");
    const image = await call(info.imageUrl);
    expect(image.status).toBe(200);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(png);
  });
});

type JournalResponse = {
  day: string;
  today: string;
  month: string;
  entries: JournalEntry[];
  calendar: Record<string, number>;
};

describe("bullet journal todo API", () => {
  test("creates, edits, completes, and deletes entries", async () => {
    let res = await call("/api/todo", { method: "POST", body: JSON.stringify({ text: "Buy milk", kind: "task" }) });
    expect(res.status).toBe(201);
    const created = ((await res.json()) as { entry: JournalEntry }).entry;
    expect(created.kind).toBe("task");
    expect(created.status).toBe("open");
    const today = new Date();
    const expectedDay = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    expect(created.day).toBe(expectedDay);

    res = await call(`/api/todo/${created.id}`, { method: "PATCH", body: JSON.stringify({ status: "done" }) });
    expect(res.status).toBe(200);
    const donePayload = (await res.json()) as { entry: JournalEntry };
    expect(donePayload.entry.status).toBe("done");

    res = await call(`/api/todo/${created.id}`, { method: "PATCH", body: JSON.stringify({ text: "Buy oat milk" }) });
    const editPayload = (await res.json()) as { entry: JournalEntry };
    expect(editPayload.entry.text).toBe("Buy oat milk");

    res = await call(`/api/todo/${created.id}`, { method: "DELETE" });
    expect(res.status).toBe(200);
    res = await call(`/api/todo/${created.id}`, { method: "DELETE" });
    expect(res.status).toBe(404);
  });

  test("validates kind, status, day, and text", async () => {
    let res = await call("/api/todo", { method: "POST", body: JSON.stringify({ text: "x", kind: "meeting" }) });
    expect(res.status).toBe(400);
    res = await call("/api/todo", { method: "POST", body: JSON.stringify({ text: "x", day: "2027-02-30" }) });
    expect(res.status).toBe(400);
    res = await call("/api/todo", { method: "POST", body: JSON.stringify({ text: "x", kind: "note", status: "done" }) });
    expect(res.status).toBe(400);
    res = await call("/api/todo", { method: "POST", body: JSON.stringify({ text: "   " }) });
    expect(res.status).toBe(400);
    res = await call("/api/todo?day=bad");
    expect(res.status).toBe(400);
    res = await call("/api/todo?month=2027-13");
    expect(res.status).toBe(400);
  });

  test("auto-migrates undone tasks to today and keeps done tasks, events, and notes", async () => {
    app.close();
    app = makeApp({ now: () => new Date(2027, 0, 3, 12, 0, 0) });
    const post = async (body: Record<string, unknown>) => {
      const res = await call("/api/todo", { method: "POST", body: JSON.stringify(body) });
      expect(res.status).toBe(201);
      return ((await res.json()) as { entry: JournalEntry }).entry;
    };
    const oldTask = await post({ text: "Renew passport", day: "2027-01-01" });
    const doneTask = await post({ text: "Pay rent", day: "2027-01-01" });
    await call(`/api/todo/${doneTask.id}`, { method: "PATCH", body: JSON.stringify({ status: "done" }) });
    const oldEvent = await post({ text: "Dentist", kind: "event", day: "2027-01-01" });
    const oldNote = await post({ text: "Idea", kind: "note", day: "2027-01-01" });
    const earlierTask = await post({ text: "Call bank", day: "2027-01-02" });

    const res = await call("/api/todo?day=2027-01-03");
    expect(res.status).toBe(200);
    const data = (await res.json()) as JournalResponse;
    expect(data.today).toBe("2027-01-03");
    const todayTasks = data.entries.filter((entry) => entry.kind === "task");
    expect(todayTasks.map((entry) => entry.text)).toEqual(["Renew passport", "Call bank"]);
    expect(todayTasks[0]!.migratedFrom).toBe("2027-01-01");
    expect(todayTasks[1]!.migratedFrom).toBe("2027-01-02");

    const jan1Res = await call("/api/todo?day=2027-01-01");
    const jan1 = (await jan1Res.json()) as JournalResponse;
    const migratedOld = jan1.entries.find((entry) => entry.id === oldTask.id)!;
    expect(migratedOld.status).toBe("migrated");
    expect(migratedOld.migratedTo).toBe(todayTasks[0]!.id);
    expect(jan1.entries.find((entry) => entry.id === doneTask.id)!.status).toBe("done");
    expect(jan1.entries.find((entry) => entry.id === oldEvent.id)!.kind).toBe("event");
    expect(jan1.entries.find((entry) => entry.id === oldNote.id)!.kind).toBe("note");
    expect(jan1.entries.some((entry) => entry.id === earlierTask.id)).toBe(false);

    const againRes = await call("/api/todo?day=2027-01-03");
    const again = (await againRes.json()) as JournalResponse;
    expect(again.entries.length).toBe(todayTasks.length);
    expect(data.calendar["2027-01-01"]).toBe(4);
    expect(data.calendar["2027-01-03"]).toBe(2);

    const manualRes = await call("/api/todo/migrate", { method: "POST" });
    const manual = (await manualRes.json()) as { migrated: number };
    expect(manual.migrated).toBe(0);
  });
});
