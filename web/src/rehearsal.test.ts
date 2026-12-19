import { describe, expect, it } from "vitest";
import { parseSheets } from "./browserImport";
import {
  affectedAt, canProtect, generatedWedding, optionsFor, outcome, scenarios,
  severity, simulate, tablesFor, testRemedy, type Scenario,
} from "./rehearsal";

function wedding() {
  return parseSheets(
    "id,capacity,wheelchairSpaces,warmth\nA,6,2,warm\nB,3,0,warm\nC,1,0,sheltered\n",
    "id,label,groupId,table,locked,needsWarmth,needsWheelchair\n" +
    "G1,Anita,K,A,yes,yes,yes\nG2,Ajay,K,A,yes,no,no\n" +
    "G3,Bela,Q,A\nG4,Bindu,Q,A\nG5,Bilal,Q,A\n" +
    "G6,Chitra,R\nG7,Charan,R\nG8,Diya,P\nG9,Ekta,J,B\n",
    "Garden reception", "rehearsal", false,
  ).event!;
}

describe("isolated rehearsal", () => {
  it.each(Object.keys(scenarios) as Scenario[])("%s defaults work without touching the planner", kind => {
    const original = wedding();
    const before = structuredClone(original);
    const trial = simulate(original, optionsFor(original, kind));
    expect(trial.title).toBe(scenarios[kind]);
    expect(trial.detail).toBeTruthy();
    trial.ev.guests[0].label = "Copy";
    trial.ev.tables[0].capacity = 0;
    expect(original).toEqual(before);
  });

  it("confirms just one party, or all pending guests alongside a walk-in", () => {
    const ev = wedding();
    const arrival = simulate(ev, optionsFor(ev, "arrival")).ev;
    expect(arrival.waitingIds).toEqual(["G6", "G7"]);
    expect(arrival.counts.pending).toBe(1);
    expect(() => simulate(arrival, {...optionsFor(arrival,"arrival"), party:"R"})).toThrow(/no more pending/);
    const walkin = simulate(ev, {...optionsFor(ev, "walkin"), includePending:true}).ev;
    expect(walkin.counts).toMatchObject({confirmed:10, assigned:6, waiting:4, pending:0});
    expect(walkin.guests.at(-1)).toMatchObject({needsWarmth:true, needsWheelchair:true, table:null});
  });

  it("protects only unlocked parties already seated together and releases them on a copy", () => {
    const ev = wedding();
    const locked = simulate(ev, optionsFor(ev, "promise", "Q")).ev;
    expect(locked.counts).toMatchObject({locked:5, pending:3});
    expect(canProtect([ev.guests[2], ev.guests[5]])).toBe(false);
    expect(canProtect([ev.guests[2], ev.guests[8]])).toBe(false);
    for (const id of ["K","R","unknown"]) {
      expect(() => simulate(ev, optionsFor(ev, "promise", id))).toThrow(/unlocked party/);
    }
    const open = simulate(locked, optionsFor(locked, "open")).ev;
    expect(open.counts).toMatchObject({locked:0, pending:0, confirmed:9});
    expect(locked.counts.locked).toBe(5);
  });

  it("defaults to a new sit-apart rule and rejects pending or same-party guests", () => {
    const ev = wedding();
    ev.separatePairs = [["G1", "G3"]];
    const options = optionsFor(ev, "separate");
    expect(options).toMatchObject({first:"G3", second:"G2"});
    const trial = simulate(ev, options).ev;
    expect(trial.separationCount).toBe(2);
    expect(trial.attention?.some(a=>a.kind==="separation")).toBe(true);
    expect(() => simulate(ev, {...options, second:"G6"})).toThrow(/confirmed/);
    expect(() => simulate(ev, {...options, second:"G4"})).toThrow(/different parties/);
  });

  it("cancels exact whole parties, skipping partial RSVPs and impossible combinations", () => {
    const ev = wedding();
    const options = optionsFor(ev, "cancellation");
    expect(options.count).toBe(6);
    const trial = simulate(ev, {...options, count:4}).ev;
    expect(trial.guests.filter(g=>!g.confirmed).map(g=>g.id)).toEqual(["G3","G4","G5","G9"]);
    expect(trial.counts).toMatchObject({confirmed:5, assigned:2, waiting:3, locked:2});
    ev.guests[7].groupId = "J";
    expect(optionsFor(ev,"cancellation").count).toBe(5);
    expect(() => simulate(ev, {...options, count:4})).toThrow(/whole seated parties/);
    for (const count of [-1, 0, 1.5, 7]) {
      expect(() => simulate(ev, {...options, count})).toThrow(/valid number/);
    }
  });

  it("loses only eligible resources, reporting affected guests at the selected table", () => {
    const ev = wedding();
    expect(tablesFor(ev,"heater").map(t=>t.id)).toEqual(["A","B"]);
    expect(tablesFor(ev,"wheelchair").map(t=>t.id)).toEqual(["A"]);
    expect(affectedAt(ev,ev.tables[0],"heater")).toBe(1);
    expect(affectedAt(ev,ev.tables[0],"wheelchair")).toBe(1);
    expect(affectedAt(ev,ev.tables[0],"closure")).toBe(5);
    const heater = simulate(ev, optionsFor(ev,"heater")).ev;
    expect(heater.attention?.map(a=>a.kind)).toEqual(["warmth"]);
    expect(heater.tables[1].warmth).toBe("warm");
    const both = optionsFor(ev,"twoHeaters");
    expect(tablesFor(simulate(ev,both).ev,"heater")).toHaveLength(0);
    expect(() => simulate(ev, {...both, other:both.table})).toThrow(/two different/);
    expect(() => simulate(ev, {...both, table:"C"})).toThrow(/matching table/);
    const wheel = simulate(ev, optionsFor(ev,"wheelchair")).ev;
    expect(wheel.attention?.map(a=>a.kind)).toEqual(["wheelchair"]);
    expect(wheel.counts.places).toBe(10);
    const closed = simulate(ev, optionsFor(ev,"closure")).ev;
    expect(closed.tables[0]).toMatchObject({capacity:0, wheelchairSpaces:0});
    expect(tablesFor(closed,"closure").map(t=>t.id)).toEqual(["B","C"]);
    const fewer = optionsFor(ev,"capacity");
    expect(simulate(ev,{...fewer,count:5}).ev.tables[0]).toMatchObject({capacity:1,wheelchairSpaces:1});
    expect(() => simulate(ev,{...fewer,count:7})).toThrow(/places to remove/);
  });

  it("keeps alternative promises and splits isolated from both charts", () => {
    const ev = wedding();
    const trial = simulate(ev, optionsFor(ev,"promise","Q")).ev;
    const remedy = {groupId:"Q", question:"May we move?", outcome:"Valid plan", movesIfApplied:3};
    const released = testRemedy(trial, {...remedy, kind:"unlockGroups", groupIds:["K","Q"]});
    expect(released.counts.locked).toBe(0);
    const parts = [["G3","G4"],["G5"]];
    const split = testRemedy(released, {...remedy, kind:"splitGroup", parts});
    expect(split.guests.slice(2,5).map(g=>g.groupId)).toEqual(["Q-1","Q-1","Q-2"]);
    expect(released.guests[2].groupId).toBe("Q");
    expect(trial.counts.locked).toBe(5);
    expect(ev.counts.locked).toBe(2);
    expect(() => testRemedy(trial, {...remedy, kind:"splitGroup", parts})).toThrow(/locked/);
    expect(() => testRemedy(released, {...remedy, kind:"splitGroup"})).toThrow(/unavailable/);
  });

  it("separates unresolved searches from proven failures and valid recoveries", () => {
    const row = {id:"A", affected:1};
    const unknown = severity({...row, status:"UNKNOWN"});
    expect(outcome("UNKNOWN")).toBe("Time limit");
    expect(unknown).toBeLessThan(severity({...row, status:"INFEASIBLE"}));
    expect(unknown).toBeGreaterThan(severity({...row, status:"FEASIBLE", moves:3}));
  });
});

describe("synthetic weddings", () => {
  it.each([400,500,1000] as const)("%i guests, no promises, eight waiting together", size => {
    const source = wedding();
    const ev = simulate(source, {...optionsFor(source,"scale"), size}).ev;
    expect(ev).toEqual(generatedWedding(size));
    expect(ev.counts).toEqual({places:size, confirmed:size, assigned:size-8, waiting:8, pending:0, locked:0});
    expect(ev.tables).toHaveLength(size/10);
    expect(new Set(ev.guests.map(g=>g.id)).size).toBe(size);
    expect(new Set(ev.tables.map(t=>t.id)).size).toBe(size/10);
    expect(ev.attention).toEqual([]);
    expect(ev.separationCount).toBe(2);
    expect(ev.guests.filter(g=>!g.table).every(g=>g.groupId==="ARRIVALS")).toBe(true);
    expect(ev.guests.some(g=>!g.table && g.needsWarmth && g.needsWheelchair)).toBe(true);
    if (size===1000) expect(() => simulate(ev, optionsFor(ev,"walkin"))).toThrow(/1,000/);
  });
});
