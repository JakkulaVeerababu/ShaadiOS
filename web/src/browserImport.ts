import Papa from "papaparse";
import type { EventView, Guest, ImportCheck, Table } from "./types";

// Mirror backend/shaadios/csv_import.py for the static demo. Only parse and
// validate here. The caller decides whether to save the new, isolated wedding.
const TABLES = "tables.csv";
const GUESTS = "guests.csv";
const RESERVED = new Set([...Object.getOwnPropertyNames(Object.prototype), "prototype"]);
const TRUE = new Set(["yes", "y", "true", "1"]);
const FALSE = new Set(["no", "n", "false", "0", ""]);
type Report = (file: string, row: number | null, column: string | null, message: string, fix: string) => void;

function readRows(
  csv: string, file: string, required: string[], report: Report,
  read: (cells: Record<string, string>, row: number) => void,
) {
  // Keep header and empty records in the array so the row numbers match the spreadsheet.
  const { data, errors } = Papa.parse<string[]>(csv.replace(/^\uFEFF+/, ""), { delimiter: "," });
  for (const e of errors) {
    report(file, e.row == null ? null : e.row + 1, null, "Cannot read this CSV row.", "Check quotation marks around each value.");
  }
  const headers = (data[0] ?? []).map(h => h.trim());
  const missing = required.filter(key => !headers.includes(key));
  if (missing.length) {
    report(file, 1, null, `Missing columns include ${missing.join(", ")}.`, `Add a header row with ${required.join(", ")}.`);
    return;
  }
  if (headers.includes("") || new Set(headers).size !== headers.length) {
    report(file, 1, null, "A column name is blank or duplicated.", "Give each column a different name.");
    return;
  }
  for (let index = 1; index < data.length; index++) {
    const values = data[index];
    if (!values.some(v => v.trim())) continue;
    if (values.length > headers.length) {
      report(file, index + 1, null, "More values than header columns.", "Quote names containing commas or remove extra values.");
      continue;
    }
    const cells: Record<string, string> = Object.create(null);
    values.forEach((value, i) => { cells[headers[i]] = value.trim(); });
    for (const column of ["id", "groupId"]) {
      if (RESERVED.has(cells[column])) report(file, index + 1, column, "This ID is reserved.", "Choose a different ID.");
    }
    read(cells, index + 1);
  }
}

function parseTables(csv: string, report: Report) {
  const tables: Table[] = [];
  const ids = new Map<string, number>();
  const positions = new Map<string, string>();
  readRows(csv, TABLES, ["id", "capacity", "wheelchairSpaces", "warmth"], report, (r, n) => {
    const error = (column: string, message: string, fix: string) => report(TABLES, n, column, message, fix);
    const id = r.id;
    if (!id) return error("id", "Table ID is empty.", "Give every table an ID such as T01.");
    if (ids.has(id)) return error("id", `Table ${id} already appears on row ${ids.get(id)}.`, "Remove the duplicate or rename one table.");
    ids.set(id, n);
    if (Array.from(id).length > 32) error("id", "Table ID is too long.", "Use up to 32 characters.");

    const integer = (column: string, fallback?: number) => {
      const value = r[column] ?? "";
      if (!value && fallback !== undefined) return fallback;
      if (/^[+-]?\d+$/.test(value) && Number.isSafeInteger(Number(value))) return Number(value);
      error(column, `“${value}” is not a whole number.`, "Enter a number such as 10.");
      return null;
    };
    const capacity = integer("capacity");
    const wheelchairSpaces = integer("wheelchairSpaces", 0);
    const warmth = (r.warmth ?? "").toLowerCase();
    if (warmth !== "warm" && warmth !== "sheltered" && warmth !== "draughty") {
      return error("warmth", `“${r.warmth ?? ""}” is not a warmth level.`, "Use warm, sheltered or draughty.");
    }
    if (capacity === null || wheelchairSpaces === null) return;
    if (capacity < 1 || capacity > 30) return error("capacity", "Capacity is outside 1–30.", "Enter the number of usable places.");
    if (wheelchairSpaces < 0 || wheelchairSpaces > capacity) {
      return error("wheelchairSpaces", `${wheelchairSpaces} wheelchair places for a table of ${capacity}.`, "Count wheelchair places within capacity.");
    }
    const x = integer("x", tables.length % 8);
    const y = integer("y", Math.floor(tables.length / 8));
    if (x === null || y === null) return;
    if (x < 0 || x > 127 || y < 0 || y > 127) {
      return error(x < 0 || x > 127 ? "x" : "y", "Map coordinate outside 0–127.", "Choose a position on the venue grid.");
    }
    const position = `${x},${y}`;
    if (positions.has(position)) return error("x", `Table overlaps ${positions.get(position)}.`, "Give each table its own x and y position.");
    positions.set(position, id);
    tables.push({ id, capacity, wheelchairSpaces, warmth, x, y });
  });
  if (!tables.length) report(TABLES, null, null, "No usable tables.", "Add at least one table row.");
  if (tables.length > 128) report(TABLES, null, null, "More than 128 tables.", "Use a venue sheet with up to 128 tables.");
  return { tables, ids };
}

function parseGuests(csv: string, tables: Map<string, number>, confirmUnseated: boolean, report: Report) {
  const guests: Guest[] = [];
  const ids = new Map<string, { row: number; group: string }>();
  const names = new Map<string, string>();
  const promises = new Map<string, string>();
  const apart: { row: number; from: string; to: string }[] = [];
  readRows(csv, GUESTS, ["id", "label", "groupId"], report, (r, n) => {
    const error = (column: string, message: string, fix: string) => report(GUESTS, n, column, message, fix);
    const { id, label, groupId, groupName } = r;
    for (const [column, limit] of [["id", 32], ["label", 120], ["groupId", 64]] as const) {
      if (!r[column]) return error(column, `${column} is empty.`, "Fill in id, label and groupId on every row.");
      if (Array.from(r[column]).length > limit) error(column, `${column} is too long.`, `Use up to ${limit} characters.`);
    }
    if (ids.has(id)) return error("id", `Guest ${id} already appears on row ${ids.get(id)?.row}.`, "Give each guest a unique ID.");
    ids.set(id, { row: n, group: groupId });

    const flag = (key: string) => {
      const word = (r[key] ?? "").toLowerCase();
      if (TRUE.has(word)) return true;
      if (!FALSE.has(word)) error(key, `“${word}” is not yes or no.`, "Use yes or no (or leave blank for no).");
      return false;
    };
    let table = r.table || null;
    if (table && !tables.has(table)) {
      error("table", `Table ${table} is not in tables.csv.`, "Fix the table ID or add the table.");
      table = null;
    }
    const locked = flag("locked");
    if (locked && !table) error("locked", "A guest without a table cannot be locked.", "Add their table or set locked to no.");
    if (locked && table) {
      const prior = promises.get(groupId);
      if (prior && prior !== table) {
        error("locked", `Locked members of ${groupId} sit at ${prior} and ${table}.`, "Unlock some members or split the group with consent.");
      } else promises.set(groupId, table);
    }
    if (groupName) {
      if (Array.from(groupName).length > 60) error("groupName", "Group name is too long.", "Use up to 60 characters.");
      const prior = names.get(groupId);
      if (prior && prior !== groupName) error("groupName", `Group ${groupId} is also called “${prior}”.`, "Use one name per group.");
      else names.set(groupId, groupName);
    }
    if (r.separateFrom) apart.push({ row: n, from: id, to: r.separateFrom });
    guests.push({
      id, label, groupId, table, locked, confirmed: !!table || confirmUnseated,
      needsWarmth: flag("needsWarmth"), needsWheelchair: flag("needsWheelchair"), prefersWarmth: flag("prefersWarmth"),
    });
  });

  // Resolve forward references only once every guest has been read.
  const separatePairs: string[][] = [];
  const seen = new Set<string>();
  for (const { row, from, to } of apart) {
    const error = (message: string, fix: string) => report(GUESTS, row, "separateFrom", message, fix);
    if (!ids.has(to)) error(`Guest ${to} is not in guests.csv.`, "Use the other guest's ID.");
    else if (from === to) error("A guest cannot sit apart from themselves.", "Choose a different guest or clear this cell.");
    else if (ids.get(from)?.group === ids.get(to)?.group) {
      error(`${from} and ${to} must sit apart but share a group.`, "Remove the separation or split the group with consent.");
    } else {
      const key = JSON.stringify([from, to].sort());
      if (seen.has(key)) continue;
      seen.add(key);
      separatePairs.push([from, to]);
    }
  }
  if (!guests.length) report(GUESTS, null, null, "No usable guests.", "Add at least one guest row.");
  if (guests.length > 1000) report(GUESTS, null, null, "More than 1,000 guests.", "Use a guest sheet with up to 1,000 people.");
  return { guests, separatePairs, groupNames: Object.fromEntries(names) };
}

export function parseSheets(
  tablesCsv: string, guestsCsv: string, name: string, eventId: string, confirmUnseated: boolean,
): { check: ImportCheck; event?: EventView } {
  const check: ImportCheck = { ok: false, saved: false, problems: [], problemCount: 0 };
  const report: Report = (file, row, column, message, fix) => {
    check.problemCount++;
    if (check.problems.length < 200) check.problems.push({ file, row, column, message, fix });
  };
  const encoder = new TextEncoder();
  if (encoder.encode(tablesCsv).length + encoder.encode(guestsCsv).length > 300_000) {
    report("Import", null, null, "The sheets exceed 300 KB.", "Use two smaller files.");
    return { check };
  }
  if (!name.trim() || Array.from(name).length > 100) {
    report("Wedding", null, "name", "A wedding name is required.", "Enter a name of up to 100 characters.");
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(eventId) || RESERVED.has(eventId)) {
    report("Wedding", null, "eventId", "Invalid wedding ID.", "Start a new wedding to generate an ID.");
  }
  const { tables, ids } = parseTables(tablesCsv, report);
  const { guests, separatePairs, groupNames } = parseGuests(guestsCsv, ids, confirmUnseated, report);
  if (check.problemCount) return { check };

  const places = tables.reduce((sum, t) => sum + t.capacity, 0);
  const seated = guests.filter(g => g.table).length;
  const waitingIds = guests.filter(g => g.confirmed && !g.table).map(g => g.id);
  check.ok = true;
  check.summary = {
    tables: tables.length, places, guests: guests.length, groups: new Set(guests.map(g => g.groupId)).size,
    seated, waiting: guests.length - seated, separations: separatePairs.length,
  };
  const confirmed = seated + waitingIds.length;
  return {
    check,
    event: {
      eventId, name: name.trim(), revision: 1, tables, guests, separatePairs, separationCount: separatePairs.length,
      groupNames, waitingIds, lastApprovalId: null, approvedRevision: null,
      counts: {
        confirmed, assigned: seated, waiting: waitingIds.length, pending: guests.length - confirmed,
        locked: guests.filter(g => g.locked).length, places,
      },
    },
  };
}
