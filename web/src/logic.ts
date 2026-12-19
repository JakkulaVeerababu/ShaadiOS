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

export function canProtect(gs: Guest[]) {
  return !!gs[0]?.table && gs.every(g => g.confirmed && !g.locked && g.table === gs[0].table);
}

export function searchGuests(guests: Guest[], query: string, limit = 12): Guest[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return guests
    .filter((g) => g.label.toLowerCase().includes(q) || g.id.toLowerCase() === q || g.groupId.toLowerCase().includes(q))
    .slice(0, limit);
}

/** Display name for a group; split parts like COUSINS-2 read "Cousins, part 2". */
export function groupName(groupId: string, names: Record<string, string> = {}): string {
  if (Object.hasOwn(names, groupId)) return names[groupId];
  const m = /^(.*)-(\d+)$/.exec(groupId);
  if (m && Object.hasOwn(names, m[1])) return `${names[m[1]]}, part ${m[2]}`;
  return groupId.replace(/-/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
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

export function tableDeltas(moves: Move[]): { leaving: Record<string, number>; arriving: Record<string, number> } {
  const leaving: Record<string, number> = Object.create(null);
  const arriving: Record<string, number> = Object.create(null);
  for (const m of moves) {
    if (m.from) leaving[m.from] = (leaving[m.from] ?? 0) + m.count;
    arriving[m.to] = (arriving[m.to] ?? 0) + m.count;
  }
  return { leaving, arriving };
}

export type StepState = "done" | "current" | "todo";

export function journey(ev: EventView, proposal: Proposal | null, hasPending: boolean): { label: string; state: StepState }[] {
  const settled = ev.counts.waiting === 0 && ev.approvedRevision===ev.revision && !hasPending && !ev.attention?.length;
  const confirm: StepState = hasPending && !proposal && !ev.attention?.length ? "current" : "done";
  const plan: StepState = settled || proposal ? "done" : confirm === "current" ? "todo" : "current";
  const review: StepState = proposal ? "current" : settled ? "done" : "todo";
  const approved: StepState = settled && !proposal ? "done" : "todo";
  return [
    { label: "Confirm RSVP", state: confirm },
    { label: "Find a plan", state: plan },
    { label: "Review moves", state: review },
    { label: "Approved", state: approved },
  ];
}
