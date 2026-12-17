import { describe, expect, it } from "vitest";
import { moveSentence, occupancy, pairParts, searchGuests, statusTone } from "./logic";
import type { Guest, Move, Table } from "./types";

const t = (id: string): Table => ({ id, capacity: 10, wheelchairSpaces: 0, warmth: "warm", x: 0, y: 0 });
const g = (id: string, table: string | null, confirmed = true, extra: Partial<Guest> = {}): Guest => ({
  id, label: `Guest ${id}`, groupId: "X", locked: false, needsWarmth: false, needsWheelchair: false,
  prefersWarmth: false, confirmed, table, ...extra,
});

describe("logic", () => {
  it("counts only confirmed, seated guests", () => {
    expect(occupancy([g("a", "T01"), g("b", "T01"), g("c", null), g("d", "T02", false)], [t("T01"), t("T02")]))
      .toEqual({ T01: 2, T02: 0 });
  });
  it("splits into pairs", () => {
    expect(pairParts(["a", "b", "c", "d", "e"])).toEqual([["a", "b"], ["c", "d"], ["e"]]);
  });
  it("searches by name, exact ID and group", () => {
    const gs = [g("G001", "T01", true, { label: "Dadi (Kamala Mehra)" }), g("G002", "T01", true, { groupId: "COUSINS" })];
    expect(searchGuests(gs, "dadi").map((x) => x.id)).toEqual(["G001"]);
    expect(searchGuests(gs, "g002").map((x) => x.id)).toEqual(["G002"]);
    expect(searchGuests(gs, "cous").map((x) => x.id)).toEqual(["G002"]);
    expect(searchGuests(gs, "  ")).toEqual([]);
  });
  it("writes usher sentences", () => {
    const m: Move = { order: 1, groupId: "FRIENDS", title: "Friends", guestIds: ["a", "b"], labels: ["Nikhil", "Sameer"],
      from: "T02", to: "T03", count: 2, firstAssignment: false, reason: "", coordinated: false };
    expect(moveSentence(m)).toBe("Take Nikhil and Sameer from T02 to T03.");
    expect(moveSentence({ ...m, from: null, labels: ["a", "b", "c"], title: "Late", count: 3 })).toBe("Seat Late, 3 people at T03.");
  });
  it("never shows approval tone for an unproven or failed search", () => {
    expect(statusTone("OPTIMAL")).toBe("ok");
    expect(statusTone("UNKNOWN")).toBe("warn");
    expect(statusTone("INFEASIBLE")).toBe("bad");
  });
});

import { journey, tableDeltas } from "./logic";
describe("journey and deltas", () => {
  it("sums leaving and arriving per table", () => {
    const m = (from: string | null, to: string, count: number) =>
      ({ order: 1, groupId: "g", title: "", guestIds: [], labels: [], from, to, count, firstAssignment: !from, reason: "", coordinated: false });
    expect(tableDeltas([m("T02", "T03", 2), m("T01", "T02", 4), m(null, "T01", 8)])).toEqual({
      leaving: { T02: 2, T01: 4 }, arriving: { T03: 2, T02: 4, T01: 8 },
    });
  });
  it("walks the steps", () => {
    const ev = { counts: { waiting: 8 }, lastApprovalId: null } as never;
    expect(journey(ev, null, false).map((s) => s.state)).toEqual(["done", "current", "todo", "todo"]);
    expect(journey(ev, null, true)[0].state).toBe("current");
  });
});

import { groupName } from "./logic";

describe("groupName", () => {
  const names = { COUSINS: "Cousins", LATE: "Sharma family" };
  it("uses the organiser's name for a group", () => {
    expect(groupName("LATE", names)).toBe("Sharma family");
  });
  it("names split parts after the original group", () => {
    expect(groupName("COUSINS-2", names)).toBe("Cousins, part 2");
  });
  it("falls back to a readable ID", () => {
    expect(groupName("T02-KAPOOR", names)).toBe("T02 Kapoor");
  });
});
