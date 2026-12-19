import { buildMoves } from "./browserChecks";
import { repeatedNames } from "./arrivals";
import type { EventView, Handoff, HandoffUpdate, Move, StepStatus } from "./types";

/** Only persist routing information, never the proposal's explanation of a guest's needs. */
type Direction = Pick<Move, "guestIds" | "order" | "from" | "to" | "coordinated"> & {
  status?: StepStatus;
  settled?: boolean;
  rerouted?: boolean;
};

export type StoredWedding = {
  ev: EventView;
  moves: Direction[];
  progressVersion?: number;
  revised?: boolean;
};

function activeSteps({ev, moves}: StoredWedding) {
  const destinations = new Map(ev.guests.filter(g => g.confirmed).map(g => [g.id, g.table]));
  return moves.map(step => ({
    ...step, guestIds: step.guestIds.filter(id => destinations.get(id) === step.to),
  })).filter(step => step.guestIds.length);
}

function routeKey({ from, to, guestIds }: Direction) {
  return JSON.stringify([from, to, [...guestIds].sort()]);
}

function pendingRoutes(moves: Direction[]) {
  return moves.filter(s => s.status !== "done").map(s => routeKey(s) + s.coordinated);
}

function sameRoutes(before: string[], moves: Direction[]) {
  const after = pendingRoutes(moves);
  return before.length === after.length && before.every((key, i) => after[i] === key);
}

function needsRouteReview(record: StoredWedding) {
  const {ev} = record;
  if (!record.moves.length || ev.revision === ev.approvedRevision) return false;
  const routes = pendingRoutes(activeSteps(record));
  if (!routes.length) return false;
  // A venue edit can make an intermediate transfer unsafe even when every final seat is valid.
  // Guests awaiting their first assignment have no approved destination to test.
  const guests = ev.guests.filter(g => g.confirmed && g.table);
  const target = Object.fromEntries(guests.map(g => [g.id, g.table!]));
  const rebuilt = reconcileDirections({...record, ev:{...ev, guests}}, target);
  return !sameRoutes(routes, rebuilt.moves);
}

/** Follow the same physical-position rules as backend/shaadios/handoff.py. */
export function reconcileDirections(record: StoredWedding, target: Record<string,string>) {
  const positions = new Map<string, string | null>();
  const acknowledged = new Set<string>();
  const rerouted = new Set<string>();
  const moves: Direction[] = [];
  const previous = activeSteps(record);
  for (const old of previous) {
    if (old.status === "done") {
      const guestIds = old.guestIds.filter(id => target[id] === old.to);
      if (guestIds.length) moves.push({ ...old, guestIds, order: moves.length + 1, settled: true });
      continue;
    }
    if (old.status === "acknowledged") acknowledged.add(routeKey(old));
    for (const id of old.guestIds) {
      if (old.rerouted || old.to !== target[id]) rerouted.add(id);
      positions.set(id, old.from);
    }
  }
  // A planned destination is not evidence of a physical transfer. In particular,
  // null means the guest has never left the entrance.
  const physical = { ...record.ev, guests: record.ev.guests.map(g =>
    positions.has(g.id) ? { ...g, table:positions.get(g.id)! } : g) };
  for (const step of buildMoves(physical, target)) {
    const {guestIds, from, to} = step;
    const changed = guestIds.some(id => rerouted.has(id));
    moves.push({
      order: moves.length + 1, guestIds, from, to,
      coordinated: step.coordinated || changed, rerouted: changed,
      status: acknowledged.has(routeKey(step)) ? "acknowledged" : "pending",
    });
  }
  const old = pendingRoutes(previous);
  return { moves, revised: !!old.length && (!!record.revised || !sameRoutes(old, moves)) };
}

export function instructionView(record: StoredWedding): Handoff {
  const {ev, progressVersion = 0, revised = false} = record;
  const paused = !!ev.attention?.length || needsRouteReview(record);
  const counts = repeatedNames(ev.guests);
  const labels = new Map(ev.guests.map(guest => [guest.id, guest.label]));
  const instructions = paused || !ev.lastApprovalId ? [] : activeSteps(record).map(step => ({
    order: step.order, from: step.from, to: step.to, coordinated: step.coordinated,
    status: step.status ?? "pending", settled: !!step.settled,
    labels: step.guestIds.map(id => {
      const label = labels.get(id)!;
      return counts.count(label) > 1 ? label + " · " + id : label;
    }),
  }));
  return { eventId: ev.eventId, revision: ev.revision, approvedRevision: ev.approvedRevision,
    progressVersion, revised, paused, instructions };
}

export function updateProgress(record: StoredWedding, update: HandoffUpdate): StoredWedding | null {
  const {baseRevision, progressVersion, order, status} = update;
  if (baseRevision !== record.ev.revision || progressVersion !== (record.progressVersion ?? 0)
      || record.ev.attention?.length || !record.ev.lastApprovalId || needsRouteReview(record)
      || !["pending","acknowledged","done"].includes(status)) return null;
  const moves = activeSteps(record);
  const index = moves.findIndex(s => s.order === order);
  const step = moves[index];
  if (!step || step.settled) return null;
  if (step.status === "done") {
    if (status !== "pending" || moves.slice(index + 1).some(s => s.status === "done")) return null;
  } else if (!moves.slice(0, index).every(s => s.status === "done")) return null;
  moves[index] = {...step, status};
  return {...record, progressVersion: progressVersion + 1, moves};
}
