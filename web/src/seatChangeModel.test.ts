import { describe, expect, it } from "vitest";
import { parseSheets } from "./browserImport";
import { seatOptions } from "./seatChangeModel";

function chart() {
  return parseSheets(
    "id,capacity,wheelchairSpaces,warmth\nA,4,2,warm\nB,3,1,sheltered\nC,2,1,warm\n",
    "id,label,groupId,table,needsWarmth,needsWheelchair,locked\n" +
    "G01,Meera,Q,A,yes,yes,no\nG02,Rani,Q,A,no,no,no\n" +
    "G03,Ravi,P,B,no,no,yes\nG04,Harish,R,B,no,no,no\n" +
    "G05,Venu,V,,no,no,no\n",
    "Sample wedding", "manual", false
  ).event!;
}

describe("manual seating choices", () => {
  it("starts from the chosen party or table and can search by guest, table and party", () => {
    const {firstParty}=seatOptions(chart());
    expect(firstParty(null,"B").id).toBe("R");
    const first=firstParty("Q","B");
    expect(first.id).toBe("Q");
    expect(first.search).toContain("rani");
    expect(first.search).toContain("g02");
    expect(first.search).toContain("q");
    expect(firstParty("P",null).unavailable).toBe("Locked");
    expect(firstParty("V",null).unavailable).toBe("RSVP pending");
  });
  it("keeps a locked selection on the requested table so the planner can explain it", () => {
    const event=chart();
    event.guests[3].locked=true;
    const party=seatOptions(event).firstParty(null,"B");
    expect(party.from).toBe("B");
    expect(party.unavailable).toBe("Locked");
  });
  it("prefers the first open table with space, heating and access, leaving the chart intact", () => {
    const ev=chart();
    const before=structuredClone(ev);
    const {firstParty,firstTable}=seatOptions(ev);
    expect(firstTable(firstParty("Q",null),false)?.id).toBe("C");
    expect(ev).toEqual(before);
  });
  it("ranks compatible partners first and honours their outgoing capacity", () => {
    const ev=chart();
    ev.tables[1].warmth="warm";
    const {firstParty,firstTable,partners}=seatOptions(ev);
    const g=firstParty("Q",null);
    expect(firstTable(g,true)?.id).toBe("B");
    expect(partners(g,ev.tables[1]).map(p=>p.id)).toEqual(["R","P"]);
  });
  it("excludes closed destinations and starts with a newly confirmed party", () => {
    const ev=chart();
    ev.tables[0].capacity=0;
    ev.guests[4].confirmed=true;
    const {firstParty,firstTable}=seatOptions(ev);
    const g=firstParty(null,null);
    expect(g.id).toBe("V");
    expect(firstTable(g,false)?.id).toBe("B");
  });
});
