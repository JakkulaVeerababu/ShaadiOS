"""Seed (or reset) the fictional wedding in the configured store. Local setup only.

    python scripts/seed.py            # uses SHAADIOS_STORE (default: file)
    python scripts/seed.py --reset    # delete and re-create the demo event

There is deliberately no reset route in the API.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from shaadios import service  # noqa: E402
from shaadios.storage import DynamoStore, get_store  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", default=str(ROOT / "examples" / "wedding-400.json"))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--reset", action="store_true")
    mode.add_argument("--if-missing", action="store_true", help="Leave an existing wedding unchanged.")
    parser.add_argument("--delete", metavar="EVENT_ID", help="Delete demo state for this event and exit.")
    args = parser.parse_args()
    store = get_store()
    if args.delete:
        store.delete_event(args.delete)
        print(f"deleted {args.delete}")
        return
    if isinstance(store, DynamoStore):
        store.ensure_table()
    data = json.loads(Path(args.file).read_text(encoding="utf-8"))
    try:
        v = service.seed(data, replace=args.reset)
    except service.ApiError as exc:
        if args.if_missing and exc.code == "eventExists":
            print("Existing wedding preserved.")
            return
        print(f"seed failed: {exc.code}: {exc.message}")
        if exc.details:
            print(json.dumps(exc.details, indent=2))
        sys.exit(1)
    c = v["counts"]
    print(f"seeded {v['eventId']} revision {v['revision']}: {c['confirmed']} confirmed, "
          f"{c['assigned']} assigned, {c['pending']} pending, {c['locked']} locked")


if __name__ == "__main__":
    main()
