import { describe, expect, it } from "vitest";
import { LANGS, USHER_TEXT } from "./usherText";

describe("usher instructions", () => {
  it("offers the same language set for the switch and the instructions", () => {
    expect(LANGS.map(l => l.id).sort()).toEqual(Object.keys(USHER_TEXT).sort());
  });

  it.each([
    ["hi", /\p{Script=Devanagari}/u, "मेहमान", "मेहमान", "रुकें", "आयोजक"],
    ["te", /\p{Script=Telugu}/u, "అతిథి", "అతిథులు", "ఆగండి", "నిర్వాహక"],
  ] as const)("checks each %s label and operational warning", (lang, script, single, many, stop, organiser) => {
    const t = USHER_TEXT[lang];
    const { changed, showRevision, progress, guests, stepDone, ...labels } = t;
    const rendered = [
      ...Object.values(labels), changed(59), showRevision(59), progress(1, 3),
      guests(1), guests(8), stepDone(3, null, "७"),
    ];
    for (const label of rendered) {
      expect(label).toMatch(script);
      expect(label).not.toMatch(/[A-Za-z\uFFFD]/);
    }
    expect(guests(1)).toBe(`1 ${single}`);
    expect(guests(8)).toBe(`8 ${many}`);
    expect(changed(59)).toContain("59");
    expect(showRevision(59)).toContain("59");
    for (const d of [0, 1, 3]) expect(progress(d, 3)).toContain(`${d}/3`);
    for (const warning of [t.coordinate, t.paused]) {
      expect(warning).toContain(stop);
      expect(warning).toContain(organiser);
    }
  });

  it.each(LANGS)("keeps the route and step in the $id checkbox name", ({ id }) => {
    const t = USHER_TEXT[id];
    const incoming = t.stepDone(7, null, "T01");
    expect(incoming).toContain(t.done);
    expect(incoming).toContain("7");
    expect(incoming).toContain(t.entry);
    expect(incoming).toContain("T01");
    const moving = t.stepDone(9, "T02", "T03");
    expect(moving).toMatch(/9.*T02.*T03/);
    expect(moving).not.toContain(t.entry);
  });
});
