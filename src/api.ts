import type { AppState, BackgroundInfo } from "./types";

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
    throw new ApiError("Cannot reach the Speed Dial server.", 0);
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
