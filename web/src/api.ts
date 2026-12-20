import type {DispatchRequest,DispatchResult} from "./dispatchTypes";
import {authenticatedHeaders,secureMode} from "./session";
export const browserMode = import.meta.env.VITE_BROWSER_DEMO === "1" && !secureMode;
import type { Command, EventView, Handoff, HandoffUpdate, ImportCheck, Proposal } from "./types";

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://127.0.0.1:3000";
// ?event=ID opens another wedding held by the same local service.
const fromUrl = typeof location !== "undefined" ? new URLSearchParams(location.search).get("event") : null;
export const EVENT_ID = (fromUrl && /^[A-Za-z0-9_-]{1,64}$/.test(fromUrl) ? fromUrl : null)
  ?? (import.meta.env.VITE_EVENT_ID as string | undefined) ?? "winter-wedding-demo";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

/** A proposed change moves the whole party, optionally exchanging it with a second party. */
export type ManualMove = {groupId:string; tableId:string; swapGroupId?:string};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (browserMode) {
    const { browserRequest } = await import("./browserStore");
    return await browserRequest(method,path,body) as T;
  }
  const auth = authenticatedHeaders();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/events/${EVENT_ID}${path}`, {
      method,
      keepalive: method === "POST" && path === "/handoff",
      headers: { ...auth, ...(body ? { "Content-Type": "application/json" } : {}) },
      redirect: secureMode ? "error" : "follow",
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "offline", "The planning service is unreachable.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data?.error ?? {};
    if (secureMode && (res.status===401 || err.code==="accessDenied" || (res.status===403 && path==="/access"))) window.dispatchEvent(new Event("shaadios:signout"));
    throw new ApiError(res.status, err.code ?? "error", err.message ?? `Request failed (${res.status}).`, err.details);
  }
  return data as T;
}

export const api = {
  access: () => request<{eventId:string;role:"organizer"|"viewer"|"usher"}>("GET", "/access"),
  dispatchMessage: (body:DispatchRequest) => request<DispatchResult>("POST","/messages",body),
  getEvent: () => request<EventView>("GET", ""),
  command: (baseRevision: number, command: Command) => request<EventView>("PATCH", "", { baseRevision, command }),
  propose: (baseRevision: number, manual?: ManualMove) =>
    request<Proposal>("POST", "/proposals", { baseRevision, manual }),
  approve: (baseRevision: number, proposalId: string) =>
    request<EventView>("POST", "/approvals", { baseRevision, proposalId }),
  handoff: () => request<Handoff>("GET", "/handoff"),
  updateHandoff: (body: HandoffUpdate) => request<Handoff>("POST", "/handoff", body),
  checkImport: (tablesCsv: string, guestsCsv: string) =>
    request<ImportCheck>("POST", "/imports/check", { tablesCsv, guestsCsv }),
  createEvent: (tablesCsv: string, guestsCsv: string, name: string, confirmUnseated: boolean) =>
    request<EventView>("POST", "/imports/create", { tablesCsv, guestsCsv, name, confirmUnseated }),
};
