import { describe, expect, it } from "vitest";
import { groupsOf } from "./logic";
import { localRepair, movementBound, tableLoads } from "./repairBounds";
import type { EventView, Guest, Table } from "./types";

function table(id: string, capacity: number, warmth: Table["warmth"], wheelchairSpaces = 0): Table {
  return { id, capacity, warmth, wheelchairSpaces, x: id.charCodeAt(0) - 65, y: 0 };
}

function guest(id: string, table: string | null, options: Partial<Guest> = {}): Guest {
  return { id, label: id, groupId: id, table, confirmed: true, locked: false,
    needsWarmth: false, needsWheelchair: false, prefersWarmth: false, ...options };
}

function wedding(tables: Table[], guests: Guest[]): EventView {
  const confirmed = guests.filter(g => g.confirmed);
  const waitingIds = confirmed.filter(g => !g.table).map(g => g.id);
  return {
    eventId: "test", name: "Test", revision: 1, approvedRevision: null, lastApprovalId: null,
    tables, guests, separationCount: 0, waitingIds,
    counts: { confirmed: confirmed.length, assigned: confirmed.length - waitingIds.length,
      waiting: waitingIds.length, pending: guests.length - confirmed.length,
      places: tables.reduce((n, t) => n + t.capacity, 0), locked: confirmed.filter(g => g.locked).length },
  };
}

function combinations<T>(values: T[], count: number): T[][] {
  if (count === 0) return [[]];
  return combinations(values, count - 1).flatMap(prefix => values.map(v => [...prefix, v]));
}

describe("movement budget", () => {
  it("keeps every party choice in every legal small chart at or below each move cap", () => {
    const halls = [
      [table("A", 2, "warm", 1), table("B", 2, "sheltered", 1), table("C", 2, "draughty")],
      [table("A", 0, "warm"), table("B", 3, "warm", 2), table("C", 2, "draughty")],
      [table("A", 3, "sheltered", 1), table("B", 1, "warm"), table("C", 2, "warm", 1)],
    ];
    // Include guests who have never been seated, mixed origins and newly overloaded tables.
    for (const tables of halls) {
      for (const ids of ["PPQR", "PPQQ", "PQRS"]) {
        const roster = [...ids].map((groupId, i) => guest(String(i), null, {
          groupId, needsWarmth: i === 2, needsWheelchair: i === 3,
        }));
        // Independent oracle: enumerate complete final charts, ignoring all initial loads.
        const groupIds = [...new Set(ids)];
        const legal = combinations(tables, groupIds.length).filter(destinations =>
          tables.every(t => {
            const seated = roster.filter(g => destinations[groupIds.indexOf(g.groupId)] === t);
            return seated.length <= t.capacity &&
              seated.filter(g => g.needsWheelchair).length <= t.wheelchairSpaces &&
              (t.warmth === "warm" || !seated.some(g => g.needsWarmth));
          }));
        expect(legal.length).toBeGreaterThan(0);
        for (const origins of combinations([null, "A", "B", "C"], roster.length)) {
          const guests = roster.map((g, i) => ({...g, table: origins[i]}));
          const ev = wedding(tables, guests);
          const groups = groupsOf(guests);
          const checks = Array.from({length: guests.length + 1}, (_, cap) => movementBound(ev, groups, cap));
          for (const destinations of legal) {
            const moved = guests.filter(g => g.table && g.table !== destinations[groupIds.indexOf(g.groupId)].id).length;
            for (let cap = moved; cap < checks.length; cap++) {
              for (const [i, id] of groupIds.entries()) {
                if (!checks[cap](groups.get(id)!, destinations[i])) {
                  throw Error("Pruned a valid chart: " + JSON.stringify({tables, ids, origins, destinations, moved, cap, id}));
                }
              }
            }
          }
        }
      }
    }
  });

  it("counts a mandatory departure from an overloaded table only once in a partly seated family", () => {
    const tables = [table("A", 3, "warm"), table("B", 1, "sheltered")];
    const family = [guest("1", "A"), guest("2", "B"), guest("3", null)].map(g => ({...g, groupId: "P"}));
    const ev = wedding(tables, [...family, guest("4", "B")]);
    expect(movementBound(ev, groupsOf(ev.guests), 1)(family, tables[0])).toBe(true);
    expect(movementBound(ev, groupsOf(ev.guests), 0)(family, tables[0])).toBe(false);
  });

  it("reserves space for two mandatory arrivals without charging them as moves", () => {
    const tables = [table("A", 2, "warm", 1), table("B", 1, "sheltered"), table("C", 3, "draughty")];
    const arrivals = [guest("4", null, {needsWarmth: true}), guest("5", null, {needsWheelchair: true})];
    const ev = wedding(tables, [guest("1", "A"), guest("2", "A"), guest("3", "B"), ...arrivals]);
    const groups = groupsOf(ev.guests);
    const allowed = movementBound(ev, groups, 2);
    for (const g of arrivals) expect(allowed([g], tables[0])).toBe(true);
    for (const g of ev.guests.slice(0, 2)) expect(allowed([g], tables[2])).toBe(true);
    expect(allowed([ev.guests[2]], tables[1])).toBe(true);
    expect(allowed([ev.guests[2]], tables[2])).toBe(false);
    expect(movementBound(ev, groups, 3)([ev.guests[2]], tables[2])).toBe(true);
  });
});

it("locks only confirmed guests at full unaffected tables for the trial and leaves the event intact", () => {
  const tables = [table("A", 1, "warm"), table("B", 1, "sheltered"), table("C", 2, "warm")];
  const ev = wedding(tables, [guest("1", "A"), guest("2", "B", {needsWarmth: true}),
    guest("3", "C"), guest("4", "A", {confirmed: false}), guest("5", null)]);
  ev.attention = [{table:"B", kind:"warmth", message:"Too cold", locked:false, guestIds:["2"]}];
  expect([...tableLoads(ev).values()]).toEqual([1, 1, 1]);
  expect(localRepair(ev)?.guests.filter(g => g.locked).map(g => g.id)).toEqual(["1"]);
  expect(ev.guests.some(g => g.locked)).toBe(false);
  expect(localRepair(wedding(tables, [guest("6", "C")]))).toBeNull();
});
