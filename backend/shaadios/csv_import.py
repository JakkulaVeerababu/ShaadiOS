"""Build an event file from two CSV exports, reporting problems row by row.

tables.csv: id,capacity,wheelchairSpaces,warmth,x,y
guests.csv: id,label,groupId,groupName,table,locked,needsWarmth,needsWheelchair,prefersWarmth,separateFrom

Each problem names the file, the spreadsheet row (header is row 1), the column and a fix,
so the organiser can correct the sheet rather than guess. Nothing is returned as an event
unless every row is clean and the whole file passes the same checks as JSON imports.
"""

from __future__ import annotations

import csv
import io

from pydantic import ValidationError

from .model import EventFile, check_event_file

TABLE_COLUMNS = ["id", "capacity", "wheelchairSpaces", "warmth", "x", "y"]
GUEST_COLUMNS = ["id", "label", "groupId", "groupName", "table", "locked", "needsWarmth",
                 "needsWheelchair", "prefersWarmth", "separateFrom"]
TRUE = {"yes", "y", "true", "1"}
FALSE = {"no", "n", "false", "0", ""}

# Client dictionaries use these built-in property names for other purposes.
RESERVED_IDS = {"__proto__", "constructor", "prototype", "toString", "valueOf",
                "hasOwnProperty", "propertyIsEnumerable", "isPrototypeOf", "toLocaleString",
                "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__"}


def _problem(file: str, row: int | None, column: str | None, message: str, fix: str) -> dict:
    return {"file": file, "row": row, "column": column, "message": message, "fix": fix}


def _rows(text: str, file: str, required: list[str], problems: list[dict]) -> list[tuple[int, dict]]:
    reader = csv.reader(io.StringIO(text.lstrip("\ufeff"), newline=""), strict=True)
    out = []
    try:
        header = [h.strip() for h in next(reader, [])]
        missing = [c for c in required if c not in header]
        if missing:
            problems.append(_problem(file, 1, None, f"Missing column{'s' if len(missing) > 1 else ''}: "
                                     f"{', '.join(missing)}.", f"Add a header row with: {', '.join(required)}."))
            return []
        if "" in header or len(set(header)) != len(header):
            problems.append(_problem(file, 1, None, "A column name is blank or duplicated.",
                                     "Give each column a different name."))
            return []
        for n, cells in enumerate(reader, start=2):
            if not any(c.strip() for c in cells):
                continue
            if len(cells) > len(header):
                problems.append(_problem(file, n, None, "More values than header columns.",
                                         "Quote names containing commas or remove extra values."))
                continue
            row = dict.fromkeys(required, "")
            row.update(zip(header, (v.strip() for v in cells)))
            for c in ("id", "groupId"):
                if row.get(c) in RESERVED_IDS:
                    problems.append(_problem(file, n, c, "This ID is reserved.", "Choose a different ID."))
            out.append((n, row))
    except csv.Error as exc:
        problems.append(_problem(file, reader.line_num, None, f"Cannot read this CSV row ({exc}).",
                                 "Check quotation marks and the length of each value."))
    return out


def _int(value: str, file: str, row: int, column: str, problems: list[dict], default: int | None = None):
    if value == "" and default is not None:
        return default
    try:
        return int(value)
    except ValueError:
        problems.append(_problem(file, row, column, f"“{value}” is not a whole number.", "Enter a number such as 10."))
        return None


def _bool(value: str, file: str, row: int, column: str, problems: list[dict]) -> bool:
    v = value.lower()
    if v in TRUE:
        return True
    if v not in FALSE:
        problems.append(_problem(file, row, column, f"“{value}” is not yes or no.", "Use yes or no (or leave blank for no)."))
    return False


def parse(tables_csv: str, guests_csv: str, *, event_id: str, name: str = "") -> dict:
    """Return {"ok": bool, "problems": [...], "event": dict | None}."""
    problems: list[dict] = []
    tables, guests, group_names, pairs = [], [], {}, []

    seen_tables: dict[str, int] = {}
    positions = {}
    for n, r in _rows(tables_csv, "tables.csv", TABLE_COLUMNS[:4], problems):
        tid = r["id"]
        if not tid:
            problems.append(_problem("tables.csv", n, "id", "Table ID is empty.", "Give every table an ID such as T01."))
            continue
        if tid in seen_tables:
            problems.append(_problem("tables.csv", n, "id", f"Table {tid} already appears on row {seen_tables[tid]}.",
                                     "Remove the duplicate or rename one table."))
            continue
        seen_tables[tid] = n
        cap = _int(r["capacity"], "tables.csv", n, "capacity", problems)
        wc = _int(r.get("wheelchairSpaces", ""), "tables.csv", n, "wheelchairSpaces", problems, default=0)
        warmth = r["warmth"].lower()
        if warmth not in ("warm", "sheltered", "draughty"):
            problems.append(_problem("tables.csv", n, "warmth", f"“{r['warmth']}” is not a warmth level.",
                                     "Use warm, sheltered or draughty, as reported by the venue team."))
            continue
        if cap is None or wc is None:
            continue
        if cap < 1 or cap > 30:
            problems.append(_problem("tables.csv", n, "capacity", f"Capacity {cap} is outside 1–30.",
                                     "Enter the number of usable places."))
            continue
        if wc < 0 or wc > cap:
            problems.append(_problem("tables.csv", n, "wheelchairSpaces",
                                     f"{wc} wheelchair places for a table of {cap}.",
                                     "Wheelchair places count within the table's places."))
            continue
        x = _int(r.get("x", ""), "tables.csv", n, "x", problems, default=(len(tables)) % 8)
        y = _int(r.get("y", ""), "tables.csv", n, "y", problems, default=(len(tables)) // 8)
        if x is None or y is None:
            continue
        if not (0 <= x <= 127 and 0 <= y <= 127):
            problems.append(_problem("tables.csv", n, "x" if not 0 <= x <= 127 else "y",
                                     "Map coordinate outside 0–127.", "Choose a position on the venue grid."))
            continue
        if (x, y) in positions:
            problems.append(_problem("tables.csv", n, "x", f"Table overlaps {positions[x, y]}.",
                                     "Give each table its own x and y position."))
            continue
        positions[x, y] = tid
        tables.append({"id": tid, "capacity": cap, "wheelchairSpaces": wc, "warmth": warmth,
                       "x": x, "y": y})

    seen_guests: dict[str, int] = {}
    separate_raw: list[tuple[int, str, str]] = []
    for n, r in _rows(guests_csv, "guests.csv", GUEST_COLUMNS[:3], problems):
        gid, label, group = r["id"], r["label"], r["groupId"]
        if not gid or not label or not group:
            col = "id" if not gid else "label" if not label else "groupId"
            problems.append(_problem("guests.csv", n, col, f"{col} is empty.", "Fill in id, label and groupId on every row."))
            continue
        if gid in seen_guests:
            problems.append(_problem("guests.csv", n, "id", f"Guest {gid} already appears on row {seen_guests[gid]}.",
                                     "Give each guest a unique ID."))
            continue
        seen_guests[gid] = n
        table = r.get("table", "") or None
        if table and table not in seen_tables:
            problems.append(_problem("guests.csv", n, "table", f"Table {table} is not in tables.csv.",
                                     "Fix the table ID or add the table."))
            table = None
        locked = _bool(r.get("locked", ""), "guests.csv", n, "locked", problems)
        if locked and not table:
            problems.append(_problem("guests.csv", n, "locked", "A guest without a table cannot be locked.",
                                     "Add their table or set locked to no."))
        if r.get("groupName"):
            if group in group_names and group_names[group] != r["groupName"]:
                problems.append(_problem("guests.csv", n, "groupName",
                                         f"Group {group} is also called “{group_names[group]}”.",
                                         "Use one name per group."))
            group_names.setdefault(group, r["groupName"])
        if r.get("separateFrom"):
            separate_raw.append((n, gid, r["separateFrom"]))
        guests.append({
            "id": gid, "label": label, "groupId": group, "initialTable": table, "locked": locked,
            "needsWarmth": _bool(r.get("needsWarmth", ""), "guests.csv", n, "needsWarmth", problems),
            "needsWheelchair": _bool(r.get("needsWheelchair", ""), "guests.csv", n, "needsWheelchair", problems),
            "prefersWarmth": _bool(r.get("prefersWarmth", ""), "guests.csv", n, "prefersWarmth", problems),
        })

    pair_seen = set()
    for n, a, b in separate_raw:
        if b not in seen_guests:
            problems.append(_problem("guests.csv", n, "separateFrom", f"Guest {b} is not in guests.csv.",
                                     "Use the other guest's ID."))
            continue
        key = frozenset((a, b))
        if a == b:
            problems.append(_problem("guests.csv", n, "separateFrom", "A guest cannot sit apart from themselves.",
                                     "Choose a different guest or clear this cell."))
        elif key not in pair_seen:
            pair_seen.add(key)
            pairs.append([a, b])

    if not tables:
        problems.append(_problem("tables.csv", None, None, "No usable tables.", "Add at least one table row."))
    if not guests:
        problems.append(_problem("guests.csv", None, None, "No usable guests.", "Add at least one guest row."))
    if len(guests) > 1000:
        problems.append(_problem("guests.csv", None, None, "More than 1,000 guests.",
                                 "Use a guest sheet with up to 1,000 people."))
    if len(tables) > 128:
        problems.append(_problem("tables.csv", None, None, "More than 128 tables.",
                                 "Use a venue sheet with up to 128 tables."))
    if problems:
        return {"ok": False, "problems": problems, "event": None}

    late = [g["id"] for g in guests if not g["initialTable"]]
    event = {"eventId": event_id, "name": name, "revision": 1, "tables": tables, "guests": guests,
             "separatePairs": pairs, "lateGuestIds": late, "groupNames": group_names}
    try:
        ev = EventFile.model_validate(event)
    except ValidationError as e:
        for err in e.errors():
            loc = err["loc"]
            file = "tables.csv" if loc and loc[0] == "tables" else "guests.csv"
            idx = loc[1] if len(loc) > 1 and isinstance(loc[1], int) else None
            src = (seen_tables if file == "tables.csv" else seen_guests)
            items = tables if file == "tables.csv" else guests
            row = src.get(items[idx]["id"]) if idx is not None else None
            problems.append(_problem(file, row, str(loc[2]) if len(loc) > 2 else None, err["msg"],
                                     "Correct the value and import again."))
        return {"ok": False, "problems": problems, "event": None}
    for issue in check_event_file(ev):
        problems.append(_problem("guests.csv", None, None, f"{issue['record']}: {issue['message']}", issue["fix"]))
    if problems:
        return {"ok": False, "problems": problems, "event": None}
    return {"ok": True, "problems": [], "event": event}


def export(event: dict) -> tuple[str, str]:
    """Write an event file back to the two CSV layouts (used to produce the sample sheets)."""
    t = io.StringIO()
    w = csv.writer(t, lineterminator="\n")
    w.writerow(TABLE_COLUMNS)
    for tb in event["tables"]:
        w.writerow([tb[c] for c in TABLE_COLUMNS])
    partner = {}
    for a, b in event.get("separatePairs", []):
        partner.setdefault(a, b)
    names = event.get("groupNames", {})
    g = io.StringIO()
    w = csv.writer(g, lineterminator="\n")
    w.writerow(GUEST_COLUMNS)
    yn = lambda v: "yes" if v else "no"  # noqa: E731
    for gu in event["guests"]:
        w.writerow([gu["id"], gu["label"], gu["groupId"], names.get(gu["groupId"], ""), gu["initialTable"] or "",
                    yn(gu["locked"]), yn(gu["needsWarmth"]), yn(gu["needsWheelchair"]), yn(gu["prefersWarmth"]),
                    partner.get(gu["id"], "")])
    return t.getvalue(), g.getvalue()
