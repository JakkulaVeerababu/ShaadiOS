import { afterEach, expect, it, vi } from "vitest";
import { importNameWarning, invitation, readArrivals, readInvitation, readyForArrivals, repeatedNames, saveArrival } from "./arrivals";
import type { EventView } from "./types";

const ev = {
  eventId: "w-333", lastApprovalId: "A3", approvedRevision: 3, revision: 3,
  guests: [{ id: "G1", label: "Aditi Shah" }, { id: "G2", label: " Aditi  SHAH " }],
  counts: { confirmed: 2, assigned: 2, waiting: 0 },
} as EventView;

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

it("reports duplicate names without conflating distinct guest IDs", () => {
  expect(repeatedNames(ev.guests).count("Aditi Shah")).toBe(2);
  expect(importNameWarning('id,groupId,label\nG1,X,"Shah, Aditi"\nG2,Y,"SHAH, Aditi"')).toContain("2 guests share one name");
  expect(importNameWarning("label,id,groupId\nA,G1,X\nB,G2,Y")).toBe("");
});

it("accepts only a matching invitation and never encodes a name or table", () => {
  const raw = invitation(ev.eventId, "G2");
  expect(JSON.parse(raw)).toEqual(["ShaadiOS", 1, ev.eventId, "G2"]);
  expect(readInvitation(raw, ev).id).toBe("G2");
  expect(() => readInvitation("https://example.com", ev)).toThrow(/invitation/);
  expect(() => readInvitation(invitation("other", "G1"), ev)).toThrow(/another wedding/);
  expect(() => readInvitation(invitation(ev.eventId, "G3"), ev)).toThrow(/Guest ID missing/);
});

it("requires an approved complete chart without flagged assignments", () => {
  expect(readyForArrivals(ev)).toBe(true);
  expect(readyForArrivals({ ...ev, revision: 4 })).toBe(false);
  expect(readyForArrivals({ ...ev, lastApprovalId: null })).toBe(false);
  expect(readyForArrivals({ ...ev, counts: { ...ev.counts, waiting: 1 } })).toBe(false);
  expect(readyForArrivals({ ...ev, attention: [{table:"T1", kind:"capacity", guestIds:["G1"], message:"Full", locked:false}] })).toBe(false);
});

it("persists only IDs under a per-wedding lock and rejects stale or duplicate updates", async () => {
  vi.stubGlobal("navigator", { locks: { request: (_key: string, cb: () => Promise<void>) => cb() } });
  const record = (id: string) => saveArrival("eventA", id, true, async () => {});
  expect((await record("G1")).changed).toBe(true);
  expect((await record("G1")).changed).toBe(false);
  expect((await record("G2")).changed).toBe(true);
  expect(localStorage.getItem("eventA")).toBe('["G1","G2"]');
  await expect(saveArrival("eventA", "G2", false, async () => { throw new Error("stale"); })).rejects.toThrow("stale");
  expect(readArrivals("eventA").size).toBe(2);
  expect(readArrivals("eventB").size).toBe(0);
  expect((await saveArrival("eventA", "G1", false, async () => {})).ids).toEqual(new Set(["G2"]));
});
