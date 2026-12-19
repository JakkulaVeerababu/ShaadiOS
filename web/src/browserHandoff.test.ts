import {describe, expect, it} from "vitest";
import {parseSheets} from "./browserImport";
import {instructionView, reconcileDirections, updateProgress, type StoredWedding} from "./browserHandoff";

function wedding(): StoredWedding {
  const sample = parseSheets(
    "id,capacity,wheelchairSpaces,warmth,x,y\nA,1,1,warm,0,0\nB,1,1,warm,1,0\nC,1,1,warm,2,0\n",
    "id,label,groupId,table,needsWheelchair\nG01,Aditi Shah,P,A,yes\nG02,ADITI  SHAH,Q,B,no\nG03,Ravi,R,C,no\n",
    "Garden reception", "demo", true,
  ).event!;
  return {
    ev: {...sample, lastApprovalId: "first", approvedRevision: 3, revision: 3},
    moves: [
      {order:1, from:null, to:"A", guestIds:["G01"], coordinated:false},
      {order:2, from:null, to:"B", guestIds:["G02"], coordinated:false},
      {order:3, from:null, to:"C", guestIds:["G03"], coordinated:false},
    ],
  };
}

describe("browser usher instructions", () => {
  it("only disambiguates duplicate labels and never exposes private data", () => {
    const result = instructionView(wedding());
    expect(result.instructions.map(i => i.labels[0])).toEqual(["Aditi Shah · G01", "ADITI  SHAH · G02", "Ravi"]);
    expect(JSON.stringify(result)).not.toMatch(/G03|guestIds|needsWheelchair|groupId/);
  });

  it("accepts a step only at the correct revision, in order and once per version", () => {
    const original = wedding();
    const claim = {baseRevision:3, progressVersion:0, order:1, status:"acknowledged" as const};
    expect(updateProgress(original, {...claim, order:2})).toBeNull();
    expect(updateProgress(original, {...claim, baseRevision:2})).toBeNull();
    const claimed = updateProgress(original, claim)!;
    expect(updateProgress(claimed, claim)).toBeNull();
    expect(claimed.progressVersion).toBe(1);
    expect(claimed.ev.revision).toBe(3);
    expect(claimed.moves[0].status).toBe("acknowledged");
    expect(original.moves[0].status).toBeUndefined();
    const done = updateProgress(claimed, {...claim, progressVersion:1, status:"done"})!;
    expect(done.moves[0].status).toBe("done");
    expect(updateProgress(done, {...claim, progressVersion:2, status:"pending"})!.moves[0].status).toBe("pending");
  });

  it("preserves done, active and waiting steps after an unchanged reapproval", () => {
    const record = wedding();
    record.moves[0].status = "done";
    record.moves[1].status = "acknowledged";
    const next = reconcileDirections(record, {G01:"A", G02:"B", G03:"C"});
    expect(next.moves.map(m => m.status)).toEqual(["done","acknowledged","pending"]);
    expect(next.moves[0].settled).toBe(true);
    expect(next.revised).toBe(false);
  });

  it("withdraws superseded directions and uses actual origins for new instructions", () => {
    const record = wedding();
    record.moves[0].status = "done";
    record.moves[1].status = "acknowledged";
    const next = reconcileDirections(record, {G01:"B", G02:"A", G03:"C"});
    expect(next.revised).toBe(true);
    expect(next.moves[0]).toMatchObject({from:"A",to:"B",guestIds:["G01"],status:"pending"});
    expect(next.moves[1]).toMatchObject({from:null,to:"A",guestIds:["G02"],status:"pending",coordinated:true});
    expect(next.moves[2]).toMatchObject({from:null,to:"C",guestIds:["G03"]});
    record.ev.guests[0].table = "B";
    record.ev.guests[1].table = "A";
    const repeated = reconcileDirections({...record, ...next}, {G01:"B", G02:"A", G03:"C"});
    expect(repeated.revised).toBe(true);
    expect(repeated.moves[1].coordinated).toBe(true);
  });

  it("prunes cancellations and refuses progress while venue safety has changed", () => {
    const record = wedding();
    record.ev.guests[0].confirmed = false;
    expect(instructionView(record).instructions.map(i=>i.order)).toEqual([2,3]);
    record.ev.attention = [{table:"B",guestIds:["G02"],kind:"warmth",locked:false,message:"Check the table."}];
    expect(instructionView(record).instructions).toEqual([]);
    expect(updateProgress(record,{baseRevision:3,progressVersion:0,order:2,status:"done"})).toBeNull();
  });

  it("pauses when losing a wheelchair place requires an earlier departure despite valid final seats", () => {
    const ev = parseSheets(
      "id,capacity,wheelchairSpaces,warmth\nA,1,1,draughty\nB,2,1,warm\nC,2,1,sheltered\n",
      "id,label,groupId,table,needsWheelchair\nG1,Anita,P,B,yes\nG2,Nila,Q,C,yes\nG3,Dev,Q,C,no\n",
      "Hall", "demo", true,
    ).event!;
    const edited: StoredWedding = {
      ev: {...ev, revision:3, approvedRevision:2, lastApprovalId:"first"},
      moves: [
        {order:1, from:"A", to:"B", guestIds:["G1"], coordinated:false},
        {order:2, from:"B", to:"C", guestIds:["G2"], coordinated:false},
      ],
    };
    expect(instructionView(edited)).toMatchObject({paused:true, instructions:[]});
    expect(updateProgress(edited, {baseRevision:3, progressVersion:0, order:1, status:"done"})).toBeNull();
    const next = reconcileDirections(edited, {G1:"B", G2:"C", G3:"C"});
    expect(next.revised).toBe(true);
    expect(next.moves.map(m=>m.from)).toEqual(["B", "A"]);
  });
});
