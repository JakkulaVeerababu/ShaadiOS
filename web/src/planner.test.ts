import { describe, expect, it } from "vitest";
import { chartCsv, wheelchairUse } from "./PlanningTools";
import { seatsFor } from "./VenueMap";
import { groupName, tableDeltas } from "./logic";
import type { EventView, Table } from "./types";

const table: Table = {id:"A", x:0, y:0, capacity:4, wheelchairSpaces:1, warmth:"warm"};
const wedding = { guests:[
  {id:"g1", label:'=A1+"X"', table:"A", needsWheelchair:true, confirmed:true},
  {id:"g2", label:"Not confirmed", table:"A", needsWheelchair:true, confirmed:false},
  {id:"g3", label:"Waiting", table:null, confirmed:true},
  {id:"g4", label:"ప్రియ, काजल", table:"A", confirmed:true},
] } as EventView;

describe("accessible seats", () => {
  it("uses a free place even when three places are occupied", () => {
    expect(seatsFor(table,3,0,0)).toEqual(["taken","taken","taken","wheel-empty"]);
    expect(seatsFor(table,3,1,0)).not.toContain("wheel-empty");
    expect(seatsFor(table,3,0,1)).not.toContain("wheel-empty");
  });
  it("counts confirmed wheelchair users on the displayed chart", () => {
    expect(wheelchairUse(wedding,null)).toEqual({A:1});
    expect(wheelchairUse(wedding,{eventId:"test", baseRevision:1, status:"OPTIMAL", message:"ok", seconds:0, proposalId:"p", assignments:{g1:"B"}})).toEqual({B:1});
  });
  it("reports over-capacity seats after a venue edit", () => {
    expect(seatsFor(table,5,0,1).at(-1)).toBe("over");
  });
});

it("exports approved assignments as text with no private fields", () => {
  const csv = chartCsv(wedding);
  expect(csv.trim().split("\r\n")).toHaveLength(3);
  expect(csv).toContain(`"'=A1+""X"""`);
  expect(csv).toContain('"ప్రియ, काजल"');
  expect(csv).not.toMatch(/wheel|waiting|not confirmed/i);
});

it("treats imported identifiers as keys even if they are Object property names", () => {
  expect(groupName("constructor")).toBe("Constructor");
  expect(tableDeltas([]).leaving["constructor"]).toBeUndefined();
});
