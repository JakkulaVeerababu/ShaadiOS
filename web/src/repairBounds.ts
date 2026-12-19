import type { EventView, Guest, Table } from "./types";

export function tableLoads(ev: EventView) {
  const loads = new Map(ev.tables.map(t => [t.id, 0]));
  for (const g of ev.guests) {
    if (g.confirmed && g.table) loads.set(g.table, (loads.get(g.table) ?? 0) + 1);
  }
  return loads;
}

// For a quick first attempt leave full, unaffected tables alone. These extra
// restrictions apply only to the first search and can never prove optimality.
export function localRepair(ev: EventView) {
  const loads = tableLoads(ev);
  const affected = new Set(ev.attention?.map(a => a.table));
  const stable = new Set(ev.tables.filter(t =>
    t.capacity > 0 && loads.get(t.id) === t.capacity && !affected.has(t.id)).map(t => t.id));
  if (!stable.size) return null;
  return {...ev, guests:ev.guests.map(g => g.confirmed && g.table && stable.has(g.table)
    ? {...g, locked:true} : g)};
}

// For a verified incumbent with M moves, every equally good or better chart
// must move at most M seated guests. A new party alone can force departures.
// If only one destination remains, reserve its seats for this bound only.
export function movementBound(ev: EventView, groups: Map<string, Guest[]>, limit: number) {
  const loads = tableLoads(ev);
  for (const party of groups.values()) {
    if (party.some(g => g.table)) continue;
    const wheel = party.filter(g => g.needsWheelchair).length;
    const warm = party.some(g => g.needsWarmth);
    const choices = ev.tables.filter(t => (!warm || t.warmth === "warm") &&
      t.wheelchairSpaces >= wheel && t.capacity >= party.length &&
      loads.get(t.id)! + party.length - t.capacity <= limit);
    if (choices.length === 1) {
      const id = choices[0].id;
      loads.set(id, loads.get(id)! + party.length);
    }
  }
  const excess = new Map(ev.tables.map(t => [t.id, Math.max(0, loads.get(t.id)! - t.capacity)]));
  const required = [...excess.values()].reduce((a,b) => a+b, 0);
  return (party: Guest[], destination: Table) => {
    // New parties may have been counted already. Never count them twice.
    if (!party.some(g => g.table)) return true;
    let minimum = required;
    const from = new Map<string,number>();
    for (const g of party) {
      if (g.table && g.table !== destination.id) from.set(g.table, (from.get(g.table) ?? 0) + 1);
    }
    for (const [id, n] of from) minimum += Math.max(0, n - excess.get(id)!);
    const entering = party.filter(g => g.table !== destination.id).length;
    const displaced = loads.get(destination.id)! + entering - destination.capacity;
    minimum += Math.max(0, displaced - excess.get(destination.id)!);
    return minimum <= limit;
  };
}
