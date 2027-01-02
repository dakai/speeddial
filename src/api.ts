import type {
  AppState,
  BackgroundInfo,
  BackgroundSettings,
  JournalDay,
  JournalEntry,
  JournalKind,
  JournalStatus,
} from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError("Cannot reach the Bujo Mark server.", 0);
  }
  let payload: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return payload as T;
}

export async function getState(): Promise<AppState> {
  const data = await request<{ state: AppState }>("/api/state");
  return data.state;
}

export async function mutateState(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: Record<string, unknown>,
): Promise<AppState> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(body);
  }
  const data = await request<{ state: AppState }>(path, init);
  return data.state;
}

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const data = await request<{ url: string }>("/api/uploads", { method: "POST", body: form });
  return data.url;
}

export async function captureScreenshot(url: string): Promise<string> {
  const data = await request<{ url: string }>("/api/screenshot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  return data.url;
}

export async function getBackground(): Promise<BackgroundInfo> {
  return request<BackgroundInfo>("/api/background");
}

export async function getBackgroundSettings(): Promise<BackgroundSettings> {
  return request<BackgroundSettings>("/api/background/settings");
}

export async function saveBackgroundSettings(settings: BackgroundSettings): Promise<BackgroundSettings> {
  return request<BackgroundSettings>("/api/background/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
}

export async function getJournal(day?: string, month?: string): Promise<JournalDay> {
  const params = new URLSearchParams();
  if (day) params.set("day", day);
  if (month) params.set("month", month);
  const query = params.toString();
  return request<JournalDay>(`/api/todo${query ? `?${query}` : ""}`);
}

export async function createJournalEntry(input: {
  kind: JournalKind;
  text: string;
  day?: string;
}): Promise<JournalEntry> {
  const data = await request<{ entry: JournalEntry }>("/api/todo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return data.entry;
}

export async function updateJournalEntry(
  id: string,
  input: { text?: string; kind?: JournalKind; status?: JournalStatus; day?: string },
): Promise<JournalEntry> {
  const data = await request<{ entry: JournalEntry }>(`/api/todo/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return data.entry;
}

export async function deleteJournalEntry(id: string): Promise<void> {
  await request<{ ok: boolean }>(`/api/todo/${id}`, { method: "DELETE" });
}
