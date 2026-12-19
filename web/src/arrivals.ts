import Papa from "papaparse";
import type { EventView, Guest } from "./types";

const nameKey = (label: string) => label.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function repeatedNames(guests: Pick<Guest, "label">[]) {
  const counts = new Map<string, number>();
  for (const { label } of guests) {
    const key = nameKey(label);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const repeated = [...counts.values()].filter(n => n > 1);
  return {
    guests: repeated.reduce((a, b) => a + b, 0),
    names: repeated.length,
    count: (label: string) => counts.get(nameKey(label)) ?? 0,
  };
}

// Only called on a successfully validated guest sheet.
export function importNameWarning(csv: string) {
  const [header, ...rows] = Papa.parse<string[]>(csv.replace(/^\uFEFF+/, ""), { delimiter: "," }).data;
  const column = header.findIndex(cell => cell.trim() === "label");
  const { names, guests } = repeatedNames(rows.filter(row => row[column]?.trim()).map(row => ({label: row[column]})));
  return names ? `${guests} guests share ${names === 1 ? "one name" : names + " names"}. Use the unique guest IDs on invitations and at the arrival desk.` : "";
}

// A QR is a lookup key, never an admission token. No names, needs or destinations.
export function invitation(eventId: string, guestId: string) {
  return JSON.stringify(["ShaadiOS", 1, eventId, guestId]);
}

export function readInvitation(raw: string, ev: EventView) {
  let data: unknown;
  try { data = JSON.parse(raw); } catch { /* non-invitation code */ }
  if (!Array.isArray(data) || data.length !== 4 || data[0] !== "ShaadiOS" || data[1] !== 1 ||
      typeof data[2] !== "string" || typeof data[3] !== "string") throw new Error("Scan a ShaadiOS invitation or enter a guest ID.");
  if (data[2] !== ev.eventId) throw new Error("This invitation belongs to another wedding.");
  const guest = ev.guests.find(g => g.id === data[3]);
  if (!guest) throw new Error("Guest ID missing from this wedding. Check with the organiser.");
  return guest;
}

export function readyForArrivals(ev: EventView) {
  return !!ev.lastApprovalId && ev.approvedRevision === ev.revision &&
    !ev.attention?.length && ev.counts.waiting === 0 && ev.counts.confirmed === ev.counts.assigned;
}

export function readArrivals(key: string): Set<string> {
  const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
  if (!Array.isArray(ids) || ids.some(id => typeof id !== "string")) throw new Error("Unreadable arrival record");
  return new Set(ids);
}

export async function saveArrival(key: string, id: string, arrived: boolean, validate: () => Promise<void>) {
  if (!navigator.locks) throw new Error("Check-in requires a browser with Web Locks on HTTPS or localhost.");
  return navigator.locks.request(key, async () => {
    await validate();
    try {
      const ids = readArrivals(key);
      const changed = ids.has(id) !== arrived;
      if (changed) {
        if (arrived) ids.add(id);
        else ids.delete(id);
        localStorage.setItem(key, JSON.stringify([...ids]));
      }
      return { ids, changed };
    } catch {
      throw new Error("Cannot save attendance on this device. Check browser storage.");
    }
  });
}
