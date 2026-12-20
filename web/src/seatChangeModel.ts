import { groupName, groupsOf, occupancy } from "./logic";
import type { EventView, Table } from "./types";

// Rank likely destinations cheaply. Only manualProblem and the actual proposal
// service decide whether a complete assignment is valid.
export function seatOptions(ev: EventView) {
  const counts = occupancy(ev.guests, ev.tables);
  const wheel = occupancy(ev.guests.filter(g => g.needsWheelchair), ev.tables);
  const tables = new Map(ev.tables.map(table => [table.id, table]));
  const groups = [...groupsOf(ev.guests)].map(([id, members]) => {
    const name = groupName(id, ev.groupNames);
    const mixed = members.some(g => g.table !== members[0].table);
    const from = mixed ? null : members[0].table;
    const unavailable = members.some(g => g.locked) ? "Locked" :
      members.some(g => !g.confirmed) ? "RSVP pending" : mixed ? "Multiple origins" : "";
    return {
      id, name, members, from, unavailable, size: members.length,
      wheel: members.filter(g => g.needsWheelchair).length,
      warm: members.some(g => g.needsWarmth),
      search: [name, id, ...members.flatMap(g => [g.id, g.label, g.table])].join(" ").toLowerCase(),
    };
  });
  const seated = new Map(ev.tables.map(t => [t.id, [] as typeof groups]));
  for (const g of groups) if (g.from) seated.get(g.from)?.push(g);

  function fits(t: Table, arriving: Party, departing?: Party) {
    return counts[t.id] + arriving.size - (departing?.size ?? 0) <= t.capacity &&
      wheel[t.id] + arriving.wheel - (departing?.wheel ?? 0) <= t.wheelchairSpaces &&
      (!arriving.warm || t.warmth === "warm");
  }

  function firstParty(initialGroup: string|null, initialTable: string|null) {
    const available = groups.filter(g => !g.unavailable);
    return groups.find(g => g.id === initialGroup)
      ?? available.find(g => initialTable && g.from === initialTable)
      ?? groups.find(g => initialTable && g.members.some(m=>m.table===initialTable))
      ?? available.find(g => !g.from)
      ?? available.find(g => ev.tables.some(t => t.id !== g.from && fits(t, g)))
      ?? available[0] ?? groups[0];
  }

  function partners(g: Party, destination: Table) {
    const list = seated.get(destination.id) ?? [];
    const source = g.from && tables.get(g.from);
    if (!source) return [];
    const rank = (partner: Party) => partner.unavailable ? 2 :
      fits(destination, g, partner) && fits(source, partner, g) ? 0 : 1;
    return [...list].sort((a,b) => rank(a) - rank(b));
  }

  function firstTable(g: Party, swapping: boolean) {
    const destinations = ev.tables.filter(t => t.id !== g.from && t.capacity);
    if (!swapping) return destinations.find(t => fits(t,g)) ?? destinations[0];
    const source = g.from && tables.get(g.from);
    return destinations.find(t => source && seated.get(t.id)?.some(p =>
      !p.unavailable && fits(t,g,p) && fits(source,p,g)))
      ?? destinations.find(t => seated.get(t.id)?.some(p=>!p.unavailable))
      ?? destinations[0];
  }

  return {groups, counts, tables, firstParty, firstTable, partners};
}

export type Party = ReturnType<typeof seatOptions>["groups"][number];
