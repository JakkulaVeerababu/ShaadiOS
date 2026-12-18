import { groupName, groupsOf } from "./logic";
import type { Attention, EventView, EvidenceCheck, Guest, Move } from "./types";

type Seats = Record<string, string>;

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

/** Recount the final assignment per person, independently of the search. */
export function verify(ev: EventView, assignments: Seats): EvidenceCheck[] {
  const confirmed = ev.guests.filter(g => g.confirmed);
  const tables = new Map(ev.tables.map(t => [t.id, t]));
  const candidate = new Map(Object.entries(assignments));
  const seated = confirmed.filter(g => candidate.has(g.id) && tables.has(candidate.get(g.id)!));
  const byTable = groupBy(seated, g => candidate.get(g.id)!);
  const byGroup = groupsOf(seated);
  const locked = confirmed.filter(g => g.locked);
  const warm = seated.filter(g => g.needsWarmth);
  const seats = new Map(seated.map(g => [g.id, candidate.get(g.id)!]));
  const pairs = (ev.separatePairs ?? []).filter(([a,b]) => seats.has(a) && seats.has(b));
  const rule = (rule: string, label: string, checked: number, ok: boolean) => ({rule, label, checked, ok});

  return [
    rule("everyone", "Every confirmed guest seated exactly once", confirmed.length,
      confirmed.length === seats.size && seats.size === candidate.size),
    rule("groups", "Groups kept together", byGroup.size,
      [...byGroup.values()].every(group => group.every(g => seats.get(g.id) === seats.get(group[0].id)))),
    rule("locks", "Promised places kept", locked.length,
      locked.every(g => seats.get(g.id) === g.table)),
    rule("capacity", "No table over its usable places", byTable.size,
      [...byTable].every(([id, guests]) => guests.length <= tables.get(id)!.capacity)),
    rule("wheelchair", "Wheelchair places available", seated.filter(g => g.needsWheelchair).length,
      [...byTable].every(([id, guests]) => guests.filter(g => g.needsWheelchair).length <= tables.get(id)!.wheelchairSpaces)),
    rule("warmth", "Required warmth met", warm.length,
      warm.every(g => tables.get(seats.get(g.id)!)!.warmth === "warm")),
    rule("separation", "Guests who must sit apart are apart", pairs.length,
      pairs.every(([a,b]) => seats.get(a) !== seats.get(b))),
  ];
}

function names(guests: Guest[]): string {
  const labels = guests.map(g => g.label.split(" (")[0]);
  return labels.length === 1 ? labels[0] : labels.slice(0, -1).join(", ") + " and " + labels.at(-1);
}

/** A saved chart may need repairs after an edit. Never flag a guest waiting for a first seat. */
export function attention(ev: EventView): Attention[] {
  const seated = ev.guests.filter(g => g.confirmed && g.table !== null);
  const guests = new Map(seated.map(g => [g.id, g]));
  const tables = new Map(ev.tables.map(t => [t.id, t]));
  const alerts: Attention[] = [];
  function alert(kind: Attention["kind"], table: string, group: Guest[], message: string) {
    alerts.push({kind, table, message, guestIds: group.map(g => g.id), locked: group.some(g => g.locked)});
  }
  for (const [a, b] of ev.separatePairs ?? []) {
    const first = guests.get(a), second = guests.get(b);
    if (first?.table && first.table === second?.table) {
      const pair = [first, second];
      alert("separation", first.table, pair, names(pair) + " must sit apart but share " + first.table + ".");
    }
  }
  for (const [id, group] of groupsOf(seated)) {
    const locations = groupBy(group, g => g.table!);
    if (locations.size <= 1) continue;
    const message = groupName(id, ev.groupNames) + " must sit together but are spread across " +
      [...locations.keys()].sort().join(", ") + ".";
    for (const [table, members] of locations) alert("group", table, members, message);
  }
  for (const [id, members] of groupBy(seated, g => g.table!)) {
    const table = tables.get(id);
    if (!table) continue;
    const warm = members.filter(g => g.needsWarmth && table.warmth !== "warm");
    const wheel = members.filter(g => g.needsWheelchair);
    if (warm.length) {
      alert("warmth", id, warm, `${id} is no longer warm, but ${names(warm)} require${warm.length === 1 ? "s" : ""} warmth.`);
    }
    if (members.length > table.capacity) {
      alert("capacity", id, members, `${id} now has ${table.capacity} places for ${members.length} seated guests.`);
    }
    if (wheel.length > table.wheelchairSpaces) {
      alert("wheelchair", id, wheel, `${id} has ${table.wheelchairSpaces} wheelchair place` +
        `${table.wheelchairSpaces === 1 ? "" : "s"} for ${wheel.length} ` +
        (wheel.length === 1 ? "guest who needs one." : "guests who need one."));
    }
  }
  return alerts;
}

function title(ev: EventView, groupId: string, members: Guest[]) {
  const first = members.map(g => g.label.split(" (")[0].split(" ")[0]);
  const labels = first.length <= 3 ? first.join(", ") : first.slice(0, 2).join(", ") + " and " + (first.length - 2) + " more";
  return groupName(groupId, ev.groupNames) + " (" + labels + ")";
}

/** Only call after verify(). A legal final layout can still need a coordinated swap. */
export function buildMoves(ev: EventView, assignments: Seats): Move[] {
  const tables = new Map(ev.tables.map(t => [t.id, t]));
  const confirmed = ev.guests.filter(g => g.confirmed);
  const positions = new Map(confirmed.filter(g => g.table !== null).map(g => [g.id, g.table!]));
  const occupancy = new Map(ev.tables.map(t => [t.id, {seated: 0, wheel: 0}]));
  const origins = new Map<string, Set<string>>();
  const arrivals = new Map<string, Set<string>>();
  const apart = new Map<string, Set<string>>();
  function add(map: Map<string, Set<string>>, key: string, value: string) {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(value);
  }
  for (const [a, b] of ev.separatePairs ?? []) {
    add(apart, a, b);
    add(apart, b, a);
  }
  for (const g of confirmed) {
    if (g.table) {
      const table = occupancy.get(g.table)!;
      table.seated++;
      if (g.needsWheelchair) table.wheel++;
      add(origins, g.groupId, g.table);
    }
    if (assignments[g.id] !== g.table) add(arrivals, assignments[g.id], g.groupId);
  }
  const changed = confirmed.filter(g => assignments[g.id] !== g.table);
  const groups = groupBy(changed, g => JSON.stringify([g.groupId, g.table, assignments[g.id]]));
  const pending = [...groups.values()].map(members => {
    const {groupId, table:from} = members[0];
    const to = assignments[members[0].id];
    const src = from ? tables.get(from) : null;
    const warm = members.filter(g => g.needsWarmth);
    const wheel = members.filter(g => g.needsWheelchair).length;
    const occupants = from ? occupancy.get(from) : null;
    const conflicts = members.flatMap(g => [...(apart.get(g.id) ?? [])]);
    const incoming = [...(arrivals.get(from ?? "") ?? [])].filter(id => id !== groupId);
    let reason = "Moves to " + to + ".";
    if (!from) {
      reason = "First assignment for a newly confirmed party.";
    } else if (src && warm.length && src.warmth !== "warm") {
      reason = `${from} is no longer warm and ${names(warm)} require${warm.length === 1 ? "s" : ""} warmth. ${to} is warm.`;
    } else if (src && occupants && occupants.seated > src.capacity) {
      reason = `${from} now has ${src.capacity} usable place${src.capacity === 1 ? "" : "s"} for ${occupants.seated} seated guests.`;
    } else if (src && occupants && wheel && occupants.wheel > src.wheelchairSpaces) {
      reason = `${from} has too few wheelchair places. ${to} can accommodate this party.`;
    } else if (conflicts.some(id => positions.get(id) === from)) {
      reason = `Resolves a sit-apart rule at ${from}.`;
    } else if (origins.get(groupId)?.has(to)) {
      reason = `Reunites this party at ${to}.`;
    } else if (incoming.length) {
      reason = `Frees ${members.length} place${members.length === 1 ? "" : "s"} at ${from} for ` +
        incoming.map(id => groupName(id, ev.groupNames)).join(" and ") + ".";
    }
    const move: Move = {
      groupId, from, to, reason, firstAssignment: from === null, count: members.length,
      labels: members.map(g => g.label), guestIds: members.map(g => g.id),
      title: title(ev, groupId, members), order: 0, coordinated: false,
    };
    return {move, wheel, conflicts};
  });
  pending.sort(({move:a}, {move:b}) =>
    Number(a.firstAssignment) - Number(b.firstAssignment) ||
    (a.from ?? "").localeCompare(b.from ?? "") || a.to.localeCompare(b.to));
  const ordered: Move[] = [];
  while (pending.length) {
    const index = pending.findIndex(({move, wheel, conflicts}) => {
      const dest = tables.get(move.to)!, used = occupancy.get(move.to)!;
      return used.seated + move.count <= dest.capacity && used.wheel + wheel <= dest.wheelchairSpaces &&
        !conflicts.some(other => positions.get(other) === move.to);
    });
    if (index === -1) {
      for (const {move} of pending) ordered.push({...move, coordinated:true, order:ordered.length + 1});
      break;
    }
    const [{move, wheel}] = pending.splice(index, 1);
    const dest = occupancy.get(move.to)!;
    dest.seated += move.count;
    dest.wheel += wheel;
    if (move.from) {
      const src = occupancy.get(move.from)!;
      src.seated -= move.count;
      src.wheel -= wheel;
    }
    for (const id of move.guestIds) positions.set(id, move.to);
    ordered.push({...move, order:ordered.length + 1});
  }
  return ordered;
}
