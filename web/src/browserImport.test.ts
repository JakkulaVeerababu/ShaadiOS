import { describe, expect, it } from "vitest";
import { parseSheets } from "./browserImport";
import tables from "../../examples/csv/tables.csv?raw";
import guests from "../../examples/csv/guests.csv?raw";
import sample from "../../examples/wedding-400.json";

const venue = "id,capacity,wheelchairSpaces,warmth\nA,3,1,warm\nB,3,0,sheltered\n";
const party = "id,label,groupId,table,needsWheelchair\n1,Amal,P,,yes\n2,Arun,P,,no\n3,Meena,Q,,no\n";
const parse = (t: string, g: string, confirm = true) => parseSheets(t, g, "  Reception  ", "w-test", confirm);

describe("static wedding CSV import", () => {
  it("reconstructs the full 400-place fixture, retaining pending RSVPs", () => {
    const { check, event } = parse(tables, guests, false);
    expect(check).toMatchObject({
      ok: true, saved: false, problems: [], problemCount: 0,
      summary: { tables: 40, places: 400, guests: 400, seated: 392, waiting: 8, separations: 1 },
    });
    expect(event?.tables).toEqual(sample.tables);
    expect(event?.guests).toEqual(sample.guests.map(({ initialTable, ...guest }) => ({
      ...guest, table: initialTable, confirmed: !!initialTable,
    })));
    expect(event?.separatePairs).toEqual(sample.separatePairs);
    expect(event?.groupNames).toEqual(sample.groupNames);
    expect(event?.waitingIds).toEqual([]);
    expect(event?.counts).toEqual({ confirmed: 392, assigned: 392, locked: 386, places: 400, waiting: 0, pending: 8 });
    expect(parse(tables, guests).event?.waitingIds).toEqual(sample.lateGuestIds);
  });

  it("seeds a first seating plan without inventing assignments", () => {
    const { check, event } = parse(venue, party);
    expect(check.summary).toEqual({ tables: 2, places: 6, guests: 3, groups: 2, seated: 0, waiting: 3, separations: 0 });
    expect(event).toMatchObject({ revision: 1, eventId: "w-test", name: "Reception", waitingIds: ["1", "2", "3"] });
    expect(event?.guests.every(g => g.confirmed && !g.table)).toBe(true);
    expect(event?.guests[0].needsWheelchair).toBe(true);
    expect(event?.tables[1]).toMatchObject({ x: 1, y: 0 });
    expect(parse(venue, party, false).event?.counts.pending).toBe(3);
  });

  it("supports BOM, CRLF, quotes, Unicode, forward references and reciprocal separations", () => {
    const g = '\uFEFFid,label,groupId,separateFrom,table,locked,needsWarmth\r\n' +
      '01,"రీనా, ""R""",A,02,A,Y,1\r\n02,काजल,B,01,B,false,no\r\n';
    const { check, event } = parse(venue, g);
    expect(check.ok).toBe(true);
    expect(event?.guests[0]).toMatchObject({ id: "01", label: 'రీనా, "R"', locked: true, needsWarmth: true });
    expect(event?.separatePairs).toEqual([["01", "02"]]);
  });

  it("reports actionable errors from both sheets with original row numbers", () => {
    const t = venue + "B,4,0,warm\nC,ten,0,sheltered\nD,5,0,cosy\n";
    const g = party + "\n1,Duplicate,X,,no\n4,Unknown,X,F,maybe\n";
    const { check, event } = parse(t, g);
    expect(event).toBeUndefined();
    expect(check.ok).toBe(false);
    expect(check.problems.map(p => [p.file, p.row, p.column])).toEqual([
      ["tables.csv", 4, "id"], ["tables.csv", 5, "capacity"], ["tables.csv", 6, "warmth"],
      ["guests.csv", 6, "id"], ["guests.csv", 7, "table"], ["guests.csv", 7, "needsWheelchair"],
    ]);
    expect(check.problems.every(p => p.message && p.fix)).toBe(true);
  });

  it("rejects malformed headers, quotation marks and invalid guest rules", () => {
    const invalid = [
      party.replace("label", "label,label"), party.replace("groupId", "other"),
      party + '4,"Missing quote\n', party + "4,More,X,,no,extra\n",
      party.replace("Amal,P", "Amal,__proto__"), party.replace("Amal,P", "Amal," + "G".repeat(65)),
      "id,label,groupId,separateFrom\nA,Asha,P,A", "id,label,groupId,separateFrom\nA,Asha,P,Z",
      "id,label,groupId,separateFrom\nA,Asha,P,B\nB,Bala,P,",
      "id,label,groupId,locked,table\nA,Asha,P,yes,A\nB,Bala,P,yes,B",
      "id,label,groupId,locked\nA,Asha,P,true",
      "id,label,groupId,groupName\nA,Asha,P,Family\nB,Bala,P,Friends",
    ];
    for (const input of invalid) {
      const result = parse(venue, input);
      expect(result.event, input).toBeUndefined();
      expect(result.check.problems[0].file).toBe("guests.csv");
    }
  });

  it("rejects invalid capacities, map positions and table identifiers", () => {
    for (const row of ["A,3,1,warm,1,1", "C,0,0,warm,3,1", "C,31,0,warm,2,2",
      "C,5,6,warm,3,2", "C,5,0,warm,1,0", "C,5,0,warm,0,-1", "C,5,0,warm,128,1", "constructor,3,0,warm,2,0"]) {
      const { check, event } = parse(venue.replace("warmth", "warmth,x,y") + row, party);
      expect(event, row).toBeUndefined();
      expect(check.problems[0]).toMatchObject({ file: "tables.csv", row: 4 });
    }
  });

  it("enforces UTF-8 byte, row and name limits and bounds error reports", () => {
    const rows = (n: number, fn: (i: number) => string) => Array.from({ length: n }, (_, i) => fn(i)).join("\n");
    expect(parse(venue, "अ".repeat(100001)).check.problems[0].message).toContain("300 KB");
    expect(parse(venue, "id,label,groupId\n" + rows(1001, i => `${i},G,P`)).check.ok).toBe(false);
    expect(parse(venue + rows(127, i => `T${i},3,1,warm`), party).check.ok).toBe(false);
    const invalid = parse(venue, party + rows(250, () => "X,,")).check;
    expect(invalid.problems.length).toBe(200);
    expect(invalid.problemCount).toBe(250);
    expect(parseSheets(venue, party, " ", "w-123", true).event).toBeUndefined();
    expect(parseSheets(venue, party, "W", "../url", true).event).toBeUndefined();
  });
});
