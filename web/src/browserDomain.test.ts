import {describe, expect, it} from "vitest";
import {applyEdit} from "./browserDomain";
import {parseSheets} from "./browserImport";

function wedding() {
  return parseSheets(
    "id,capacity,wheelchairSpaces,warmth,x,y\nA,4,0,warm,0,0\n",
    "id,label,groupId,table,locked\nG01,Aditya,P,A,no\nG02,Meera,P,A,yes\n",
    "Reception", "demo", true,
  ).event!;
}

describe("walk-ins and table promises", () => {
  const walkIn = {type:"addGuest", label:"Arjun", groupId:"P"} as const;

  it("rejects a walk-in if any party member is locked, without changing the wedding", () => {
    const ev = wedding();
    const before = structuredClone(ev);
    expect(() => applyEdit(ev, walkIn)).toThrow(/unlock.*separate party/i);
    expect(ev).toEqual(before);

    const unlocked = applyEdit(ev, {type:"unlockGroup", groupId:"P"});
    const updated = applyEdit(unlocked, walkIn);
    expect(updated.revision).toBe(ev.revision + 2);
    expect(updated.counts.waiting).toBe(1);
    expect(updated.guests.at(-1)).toMatchObject({label:"Arjun", groupId:"P", table:null});
  });

  it("allows a separate party without disturbing the promise", () => {
    const ev = wedding();
    const updated = applyEdit(ev, {type:"addGuest", label:"Arjun", newGroupName:"Visitors"});
    expect(updated.guests.slice(0,2)).toEqual(ev.guests);
    expect(updated.guests.at(-1)?.groupId).not.toBe("P");
    expect(updated.counts).toMatchObject({locked:1, waiting:1});
  });
});
