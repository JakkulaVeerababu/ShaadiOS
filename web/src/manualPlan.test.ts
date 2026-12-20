import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSheets } from "./browserImport";
import { browserRequest } from "./browserStore";
import { manualPlan, manualProblem } from "./manualPlan";
import type { Proposal } from "./types";

function wedding(confirm = false) {
  return parseSheets(
    "id,capacity,wheelchairSpaces,warmth\nA,2,1,warm\nB,2,1,warm\nC,2,1,sheltered\nD,3,0,warm\n",
    "id,label,groupId,table,needsWheelchair,needsWarmth,prefersWarmth,locked,separateFrom\n" +
    "G1,Anita,X,A,yes\nG2,Kamal,X,A,no,yes\nG3,Anil,Y,B,no,no,yes,no,G5\nG4,Sunita,Y,B\n" +
    "G5,Nila,P,D,no,no,no,yes\nG6,Arun,Z\n",
    "The Garden", "demo", confirm,
  ).event!;
}

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe("manual seating", () => {
  it("previews a feasible exact move, recounting optional warmth without changing the chart", () => {
    const ev = wedding(), before = structuredClone(ev);
    const manual = {groupId:"Y", tableId:"C"};
    expect(manualProblem(ev, manual)).toBeNull();
    const plan = manualPlan(ev, manual);
    expect(plan).toMatchObject({
      status:"FEASIBLE", provenMinimum:false, moveCount:2, unmetPreferences:1,
      assignments:{G1:"A",G2:"A",G3:"C",G4:"C",G5:"D"},
      evidence:{lowerBound:null,workers:0},
    });
    expect(plan.evidence!.checks.filter(c=>c.ok)).toHaveLength(7);
    expect(ev).toEqual(before);
  });

  it("allows a two-party swap across full tables and flags both movements for coordination", () => {
    const plan = manualPlan(wedding(), {groupId:"X",tableId:"B",swapGroupId:"Y"});
    expect(plan.moveCount).toBe(4);
    expect(plan.moves!.filter(m=>m.coordinated)).toHaveLength(2);
    expect(plan.assignments).toEqual({G1:"B",G2:"B",G3:"A",G4:"A",G5:"D"});
  });

  it.each([
    [{groupId:"Y",tableId:"B"}, "already"],
    [{groupId:"X",tableId:"B"}, "places"],
    [{groupId:"X",tableId:"C"}, "heated"],
    [{groupId:"X",tableId:"D"}, "wheelchair"],
    [{groupId:"P",tableId:"B"}, "promised"],
    [{groupId:"Z",tableId:"C"}, "RSVP"],
    [{groupId:"Y",tableId:"D"}, "apart"],
    [{groupId:"X",tableId:"B",swapGroupId:"P"}, "promised"],
    [{groupId:"Y",tableId:"C",swapGroupId:"X"}, "other party"],
  ] as const)("blocks an unsafe move %o", (move, reason) => {
    const ev = wedding();
    expect(manualProblem(ev, move)).toContain(reason);
    expect(() => manualPlan(ev, move)).toThrow(reason);
  });

  it("seats a waiting party only when all confirmed guests are assigned", () => {
    const ev = wedding(true);
    expect(manualProblem(ev, {groupId:"Y",tableId:"C"})).toContain("waiting");
    expect(manualProblem(ev, {groupId:"Z",tableId:"B",swapGroupId:"Y"})).toContain("waiting");
    const plan = manualPlan(ev, {groupId:"Z",tableId:"C"});
    expect(plan.counts).toMatchObject({firstAssignments:1, moved:0, assignedAfter:6});
    ev.guests[5].groupId = "X";
    expect(manualProblem(ev, {groupId:"X",tableId:"C"})).toContain("mixed");
  });

  it("keeps a valid draft through an invalid request and publishes only on approval", async () => {
    vi.stubGlobal("navigator", {locks:{request: (_key:string, cb:()=>Promise<void>) => cb()}});
    const submit = (groupId:string, tableId:string) =>
      browserRequest("POST","/proposals",{baseRevision:1,manual:{groupId,tableId}}) as Promise<Proposal>;
    const plan = await submit("FRIENDS","T03");
    await expect(submit("COUSINS","T02")).rejects.toMatchObject({status:422,code:"invalidManualMove"});
    expect(localStorage.length).toBe(0);
    const approval = {baseRevision:1,proposalId:plan.proposalId};
    await expect(browserRequest("POST","/approvals",approval)).resolves.toMatchObject({revision:2});
    await expect(browserRequest("GET","/handoff",null)).resolves.toMatchObject({
      instructions:[{from:"T02",to:"T03",status:"pending"}],
    });
    await expect(submit("FRIENDS","T01")).rejects.toMatchObject({status:409});
  });

  it("rejects direct assignment input and refuses an outdated manual draft", async () => {
    vi.stubGlobal("navigator", {locks:{request: (_key:string, cb:()=>Promise<void>) => cb()}});
    const baseRevision = 1;
    await expect(browserRequest("POST","/proposals",{baseRevision,assignments:{G001:"T02"}}))
      .rejects.toMatchObject({status:422,code:"invalidFields"});
    const plan = await browserRequest("POST","/proposals",{
      baseRevision,manual:{groupId:"COUSINS",tableId:"T02",swapGroupId:"FRIENDS"},
    }) as Proposal;
    expect(plan.moveCount).toBe(6);
    await browserRequest("PATCH","",{baseRevision,command:{type:"lockGroup",groupId:"FRIENDS"}});
    await expect(browserRequest("POST","/approvals",{baseRevision,proposalId:plan.proposalId}))
      .rejects.toMatchObject({status:409,code:"staleRevision"});
    await expect(browserRequest("GET","/handoff",null)).resolves.toMatchObject({instructions:[]});
  });
});
