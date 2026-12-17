"""Turn two CSV sheets into an event file, reporting problems by row. Local setup only.

    python scripts/import_csv.py examples/csv/tables.csv examples/csv/guests.csv --out my-wedding.json
    python scripts/import_csv.py tables.csv guests.csv --seed       # also load it into the store
    python scripts/import_csv.py --export-sample                    # write examples/csv/ from the demo
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from shaadios import csv_import, service  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("tables", nargs="?")
    ap.add_argument("guests", nargs="?")
    ap.add_argument("--event-id", default="imported-wedding")
    ap.add_argument("--name", default="")
    ap.add_argument("--out")
    ap.add_argument("--seed", action="store_true", help="Seed the configured store (replaces this event).")
    ap.add_argument("--export-sample", action="store_true")
    args = ap.parse_args()

    if args.export_sample:
        event = json.loads((ROOT / "examples" / "wedding-400.json").read_text(encoding="utf-8"))
        t, g = csv_import.export(event)
        out = ROOT / "examples" / "csv"
        out.mkdir(exist_ok=True)
        (out / "tables.csv").write_text(t, encoding="utf-8")
        (out / "guests.csv").write_text(g, encoding="utf-8")
        print(f"wrote {out / 'tables.csv'} and {out / 'guests.csv'}")
        return 0
    if not (args.tables and args.guests):
        ap.error("give tables.csv and guests.csv")

    result = csv_import.parse(Path(args.tables).read_text(encoding="utf-8-sig"),
                              Path(args.guests).read_text(encoding="utf-8-sig"),
                              event_id=args.event_id, name=args.name)
    if not result["ok"]:
        print(f"{len(result['problems'])} problem(s); nothing was imported.\n")
        for p in result["problems"]:
            where = p["file"] + (f" row {p['row']}" if p["row"] else "") + (f", {p['column']}" if p["column"] else "")
            print(f"  {where}: {p['message']}  Fix: {p['fix']}")
        return 1
    ev = result["event"]
    print(f"ok: {len(ev['tables'])} tables, {len(ev['guests'])} guests, {len(ev['lateGuestIds'])} without a table")
    if args.out:
        Path(args.out).write_text(json.dumps(ev, indent=1), encoding="utf-8")
        print(f"wrote {args.out}")
    if args.seed:
        service.seed(ev, replace=True)
        print(f"seeded {ev['eventId']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
