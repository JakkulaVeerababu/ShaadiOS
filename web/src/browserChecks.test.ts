import { describe, expect, it } from "vitest";
import wedding from "../../examples/wedding-400.json?raw";
import { attention, buildMoves, verify } from "./browserChecks";
import type { EventView, Guest, Table } from "./types";

function sample() {
  const data = JSON.parse(wedding);
  const ev: EventView = { ...data, guests:data.guests.map((g: Guest & {initialTable:string|null}) =>
    ({...g, table:g.initialTable, confirmed:true})) };
  const fixed: Record<string,string> = {COUSINS:"T02", FRIENDS:"T03", LATE:"T01"};
  const plan = Object.fromEntries(ev.guests.map(g => [g.id, fixed[g.groupId] ?? g.table!]));
  return {ev, plan};
}

function small() {
  const {ev} = sample();
  const table = (id:string):Table => ({id, x:0, y:0, capacity:2, warmth:"warm", wheelchairSpaces:1});
  const guest = (id:string, table:string):Guest => ({
    id, label:id, groupId:id, needsWarmth:false, needsWheelchair:false, prefersWarmth:false,
    locked:false, confirmed:true, table,
  });
  ev.tables = ["A","B","C"].map(table);
  ev.guests = [guest("a","A"), guest("b","B")];
  ev.separatePairs = [];
  return ev;
}

describe("browser assignment verification", () => {
  it("recounts all seven rules for the 400-place reference repair", () => {
    const {ev,plan} = sample();
    const checks = verify(ev, plan);
    expect(checks).toHaveLength(7);
    expect(checks.every(c => c.ok)).toBe(true);
    expect(checks.find(c => c.rule === "everyone")?.checked).toBe(400);
    expect(checks.find(c => c.rule === "locks")?.checked).toBe(386);
    expect(buildMoves(ev,plan).map(m => [m.order,m.from,m.to,m.count,m.coordinated])).toEqual([
      [1,"T02","T03",2,false], [2,"T01","T02",4,false], [3,null,"T01",8,false],
    ]);
    expect(attention(ev)).toEqual([]);
  });

  it("detects broken membership, locks, grouping, warmth and capacity independently", () => {
    const {ev,plan} = sample();
    ev.tables.find(t => t.id === "T03")!.warmth = "draughty";
    const bad = verify(ev,{...plan, G001:"T03", unknown:"T01"});
    expect(bad.filter(c => !c.ok).map(c=>c.rule)).toEqual(
      expect.arrayContaining(["everyone","locks","groups","capacity","warmth"]));
    expect(verify(ev,{...plan,G001:"T99"})[0].ok).toBe(false);
    delete plan.G001;
    expect(verify(ev,plan)[0].ok).toBe(false);
    ev.guests[0].confirmed = false;
    expect(verify(ev,plan)[0].ok).toBe(true);
    expect(verify(ev,{...plan,G001:"T01"})[0].ok).toBe(false);
  });

  it("does not treat prototype properties as guest IDs", () => {
    const ev = small();
    ev.guests[0].id = "constructor";
    expect(verify(ev,{b:"B"})[0].ok).toBe(false);
    expect(verify(ev,{constructor:"A", b:"B"})[0].ok).toBe(true);
  });

  it("reports heater and promise in the approved chart, with names in the repair rationale", () => {
    const {ev,plan} = sample();
    ev.tables[0].warmth = "sheltered";
    expect(attention(ev)[0]).toMatchObject({
      table:"T01", kind:"warmth", locked:true, message:"T01 is no longer warm, but Dadi requires warmth.",
    });
    const moves = buildMoves(ev, {...plan,G001:"T02",G002:"T02"});
    expect(moves.find(m=>m.groupId === "DADI")?.reason).toContain("Dadi requires warmth");
  });

  it("reports every split location plus practical needs after venue changes", () => {
    const ev = small();
    ev.guests[0].groupId = "b";
    ev.guests[0].needsWheelchair = true;
    ev.tables[0].wheelchairSpaces = ev.tables[0].capacity = 0;
    expect(attention(ev).map(a=>a.kind)).toEqual(["group","group","capacity","wheelchair"]);
    ev.guests[1].table = "A";
    ev.separatePairs = [["a","b"]];
    expect(attention(ev)[0].kind).toBe("separation");
  });

  it.each(["wheelchair", "separation"])("orders the donor move first when limited by %s", rule => {
    const ev = small();
    if (rule === "wheelchair") ev.guests.forEach(g => { g.needsWheelchair = true; });
    else ev.separatePairs = [["a","b"]];
    expect(verify(ev,{a:"B",b:"B"}).find(c => c.rule === rule)?.ok).toBe(false);
    const moves = buildMoves(ev,{a:"B",b:"C"});
    expect(moves.map(m=>m.from)).toEqual(["B","A"]);
    expect(moves.every(m=>!m.coordinated)).toBe(true);
  });

  it("flags every remaining instruction in a full-table swap for coordination", () => {
    const ev = small();
    ev.tables.forEach(t => { t.capacity = 1; });
    expect(buildMoves(ev,{a:"B",b:"A"}).map(m=>m.coordinated)).toEqual([true,true]);
  });
});
