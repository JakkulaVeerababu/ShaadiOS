import type { Command, EventView, Handoff, Proposal } from "./types";

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://127.0.0.1:3000";
export const EVENT_ID = (import.meta.env.VITE_EVENT_ID as string | undefined) ?? "winter-wedding-demo";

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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/events/${EVENT_ID}${path}`, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "offline", "The planning service is unreachable.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data?.error ?? {};
    throw new ApiError(res.status, err.code ?? "error", err.message ?? `Request failed (${res.status}).`, err.details);
  }
  return data as T;
}

export const api = {
  getEvent: () => request<EventView>("GET", ""),
  command: (baseRevision: number, command: Command) => request<EventView>("PATCH", "", { baseRevision, command }),
  propose: (baseRevision: number) => request<Proposal>("POST", "/proposals", { baseRevision }),
  approve: (baseRevision: number, proposalId: string) =>
    request<EventView>("POST", "/approvals", { baseRevision, proposalId }),
  handoff: () => request<Handoff>("GET", "/handoff"),
};
