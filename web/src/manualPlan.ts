import { ApiError, type ManualMove } from "./api";
import { buildMoves, verify } from "./browserChecks";
import { groupName, groupsOf } from "./logic";
import type { EventView, Guest, Proposal } from "./types";

/** All other parties keep their original assignments, including pending RSVPs. */
function candidate(ev: EventView, move: ManualMove) {
  if (!move || typeof move !== "object" ||
      Object.keys(move).some(k => !["groupId","tableId","swapGroupId"].includes(k))) {
    return "Choose a party and a destination table.";
  }
  const { groupId, tableId, swapGroupId } = move;
  const target = ev.tables.find(t => t.id === tableId);
  if (!target?.capacity) return "Select an open destination table.";
  const groups = groupsOf(ev.guests);
  function party(id: string): string | Guest[] {
    const members = groups.get(id);
    if (!members) return "Choose a party on the current guest list.";
    const name = groupName(id, ev.groupNames);
    if (members.some(g => !g.confirmed)) return "Confirm all RSVPs for " + name + " first.";
    if (members.some(g => g.locked)) return name + " has a promised seat. Agree on a change and unlock the party first.";
    if (members.some(g => g.table !== members[0].table)) return name + " has mixed starting positions. Use Find a plan to seat them together.";
    return members;
  }
  const first = party(groupId);
  if (typeof first === "string") return first;
  const from = first[0].table;
  if (from === tableId) return "This party is already at " + tableId + ". Choose another table.";
  const changes = new Map([[groupId, tableId]]);
  if (swapGroupId !== undefined) {
    if (!from) return "A waiting party can take free seats. Choose a seated party for a swap.";
    const second = party(swapGroupId);
    if (typeof second === "string") return second;
    if (second[0].table !== tableId) return "Select the other party from " + tableId + ".";
    changes.set(swapGroupId, from);
  }
  const guests = ev.guests.filter(g => g.confirmed);
  const assignments: Record<string,string> = Object.create(null);
  for (const g of guests) {
    const table = changes.get(g.groupId) ?? g.table;
    if (!table) return "Other guests are still waiting. Use Find a plan to seat everyone.";
    assignments[g.id] = table;
  }
  const checks = verify(ev, assignments);
  const failed = checks.find(c => !c.ok);
  if (failed) {
    const locations = new Map(guests.map(g => [g.id, assignments[g.id]]));
    switch (failed.rule) {
      case "capacity":
      case "wheelchair": {
        const wheelchair = failed.rule === "wheelchair";
        const used = new Map<string,number>();
        for (const g of guests) {
          if (wheelchair && !g.needsWheelchair) continue;
          const id = assignments[g.id];
          used.set(id, (used.get(id) ?? 0) + 1);
        }
        for (const t of ev.tables) {
          const n = used.get(t.id) ?? 0, limit = wheelchair ? t.wheelchairSpaces : t.capacity;
          if (n > limit) return t.id + " would need " + n + (wheelchair ? " wheelchair" : "") +
            " places but has " + limit + ". Choose a different table or swap.";
        }
        break;
      }
      case "warmth": {
        const heated = new Set(ev.tables.filter(t => t.warmth === "warm").map(t => t.id));
        const guest = guests.find(g => g.needsWarmth && !heated.has(assignments[g.id]));
        if (guest) return guest.label + " needs a heated table. Choose a warm destination.";
        break;
      }
      case "separation": {
        const pair = ev.separatePairs?.find(([a,b]) => locations.has(a) && locations.get(a) === locations.get(b));
        if (pair) return pair.join(" and ") + " must sit apart. Choose a different table or swap.";
        break;
      }
      case "groups":
        return "Another party is split across tables. Use Find a plan to seat everyone together.";
    }
    return "The proposed seats failed a seating check. Use Find a plan.";
  }
  return {checks, assignments, guests};
}

/** Display the exact current-chart conflict without creating a draft. */
export function manualProblem(ev: EventView, move: ManualMove): string | null {
  const result = candidate(ev, move);
  return typeof result === "string" ? result : null;
}

export function manualPlan(ev: EventView, move: ManualMove): Proposal {
  const start = performance.now();
  const result = candidate(ev, move);
  if (typeof result === "string") throw new ApiError(422, "invalidManualMove", result);
  const {assignments, guests, checks} = result;
  const moves = buildMoves(ev, assignments);
  const moved = guests.filter(g => g.table && g.table !== assignments[g.id]).length;
  const first = guests.filter(g => !g.table).length;
  if (moves.filter(m=>!m.firstAssignment).reduce((n,m)=>n+m.count,0) !== moved ||
      moves.filter(m=>m.firstAssignment).reduce((n,m)=>n+m.count,0) !== first) {
    throw new ApiError(422, "invalidManualMove", "Could not confirm the movement order. Use Find a plan.");
  }
  const groups = [...groupsOf(guests).values()];
  const unlocked = groups.filter(members => !members.some(g => g.locked));
  const warm = new Set(ev.tables.filter(t => t.warmth === "warm").map(t => t.id));
  const seconds = (performance.now() - start)/1000;
  return {
    eventId:ev.eventId, baseRevision:ev.revision, proposalId:"P-"+crypto.randomUUID(),
    status:"FEASIBLE", provenMinimum:false, message:"Manual change passes all 7 seating checks.",
    seconds, assignments, moves, moveCount:moved,
    changedTables:[...new Set(moves.flatMap(m=>m.from?[m.from,m.to]:[m.to]))].sort(),
    unmetPreferences:guests.filter(g => g.prefersWarmth && !g.needsWarmth && !warm.has(assignments[g.id])).length,
    counts:{confirmed:guests.length,previouslyAssigned:guests.length-first,moved,unchanged:guests.length-first-moved,
      firstAssignments:first,assignedAfter:guests.length,waitingAfter:0},
    evidence:{checks,seconds,tables:ev.tables.length,groups:groups.length,lockedGroups:groups.length-unlocked.length,
      movableGroups:unlocked.length,movableGuests:unlocked.reduce((n,g)=>n+g.length,0),
      decisions:0,ruledOut:0,constraints:0,lowerBound:null,workers:0},
  };
}
