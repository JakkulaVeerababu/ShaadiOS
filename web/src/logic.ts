import type { EventView, Guest, Move, Proposal, Table } from "./types";

export function occupancy(guests: Guest[], tables: Table[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(tables.map((t) => [t.id, 0]));
  for (const g of guests) if (g.confirmed && g.table) out[g.table] = (out[g.table] ?? 0) + 1;
  return out;
}

export function proposedOccupancy(ev: EventView, proposal: Proposal | null): Record<string, number> {
  if (!proposal?.assignments) return occupancy(ev.guests, ev.tables);
  const out: Record<string, number> = Object.fromEntries(ev.tables.map((t) => [t.id, 0]));
  for (const t of Object.values(proposal.assignments)) out[t] = (out[t] ?? 0) + 1;
  return out;
}

export function groupsOf(guests: Guest[]): Map<string, Guest[]> {
  const m = new Map<string, Guest[]>();
  for (const g of guests) {
    const list = m.get(g.groupId) ?? [];
    list.push(g);
    m.set(g.groupId, list);
  }
  return m;
}

export function searchGuests(guests: Guest[], query: string, limit = 12): Guest[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return guests
    .filter((g) => g.label.toLowerCase().includes(q) || g.id.toLowerCase() === q || g.groupId.toLowerCase().includes(q))
    .slice(0, limit);
}

export function pairParts(ids: string[]): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += 2) out.push(ids.slice(i, i + 2));
  return out;
}

export function moveSentence(m: Move): string {
  const who = m.labels.length <= 2 ? m.labels.join(" and ") : `${m.title}, ${m.count} people`;
  return m.from ? `Take ${who} from ${m.from} to ${m.to}.` : `Seat ${who} at ${m.to}.`;
}

export const WARMTH_LABEL: Record<Table["warmth"], string> = {
  warm: "Warm",
  sheltered: "Sheltered",
  draughty: "Draughty",
};

export const WARMTH_ICON: Record<Table["warmth"], string> = {
  warm: "♨",
  sheltered: "◐",
  draughty: "≋",
};

export function statusTone(status: Proposal["status"]): "ok" | "warn" | "bad" {
  if (status === "OPTIMAL") return "ok";
  if (status === "FEASIBLE" || status === "UNKNOWN") return "warn";
  return "bad";
}
