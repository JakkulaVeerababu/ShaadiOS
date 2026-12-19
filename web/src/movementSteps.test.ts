import { describe, expect, it } from "vitest";
import { aisleRoute, chartAt, movementSteps } from "./movementSteps";
import { buildMoves } from "./browserChecks";
import { parseSheets } from "./browserImport";
import { centre, entrance } from "./VenueMap";
import tables from "../../examples/csv/tables.csv?raw";
import guests from "../../examples/csv/guests.csv?raw";

const wedding = parseSheets(tables, guests, "Winter", "preview", true).event!;
const destinations = new Map([["FRIENDS", "T03"], ["COUSINS", "T02"], ["LATE", "T01"]]);
const target = Object.fromEntries(wedding.guests.map(g => [g.id, destinations.get(g.groupId) ?? g.table!]));
const steps = movementSteps(buildMoves(wedding, target));

describe("previewing movement without changing a wedding", () => {
  it("counts placements separately from transfers and preserves protected seats", () => {
    const before = JSON.stringify(wedding);
    expect(steps.map(step => step[0].groupId)).toEqual(["FRIENDS", "COUSINS", "LATE"]);
    expect([0, 1, 2, 3].map(i => {
      const snapshot = chartAt(wedding.guests, steps, i);
      return ["T01", "T02", "T03"].map(id => snapshot.tables.get(id)!.seated);
    })).toEqual([[6, 8, 8], [6, 6, 10], [2, 10, 10], [10, 10, 10]]);
    const result = chartAt(wedding.guests, steps, 3);
    expect(result).toMatchObject({ waiting: 0, seated: 400, transferred: 6, first: 8 });
    expect(result.tables.get("T01")).toEqual({ reserved: 2, seated: 10, arrived: 8, wheel: 1 });
    expect(chartAt(wedding.guests, steps, 0)).toMatchObject({ waiting: 8, seated: 392, transferred: 0, first: 0 });
    expect(JSON.stringify(wedding)).toBe(before);
  });

  it("does not show an impossible intermediate chart during a coordinated swap", () => {
    const swap = parseSheets("id,capacity,wheelchairSpaces,warmth\nA,1,0,warm\nB,1,0,warm",
      "id,label,groupId,table\nA1,Meena,X,A\nB1,Shilpa,Y,B", "Swap", "test", true).event!;
    const moves = buildMoves(swap, { A1: "B", B1: "A" });
    expect(moves.every(m => m.coordinated)).toBe(true);
    const batch = movementSteps(moves.reverse());
    expect(batch).toHaveLength(1);
    expect(batch[0].map(m => m.order)).toEqual([1, 2]);
    const result = chartAt(swap.guests, batch, 1);
    expect(result.transferred).toBe(2);
    expect([...result.tables.values()].map(t => t.seated)).toEqual([1,1]);
  });

  it("handles vertical, horizontal, diagonal and entrance routes using the hall grid", () => {
    const first = centre(wedding.tables[0]);
    const below = centre({...wedding.tables[0], y: 1});
    const beside = centre({...wedding.tables[0], x: 1});
    for (const [a,b] of [[first, below], [first, beside], [below, beside], [entrance, below], [entrance, first]]) {
      const path = aisleRoute(a, b, a === entrance);
      expect(path).toMatch(/^M/);
      expect(path).toContain("Q");
      expect(path).not.toMatch(/NaN|Infinity/);
    }
    expect(aisleRoute(first, below, false)).not.toEqual(aisleRoute(below, first, false));
  });
});
