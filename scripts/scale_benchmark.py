"""Scale test: fictional 500- and 1,000-guest weddings, timed honestly.

Each wedding has every table full except 8 places spread over three tables (4 + 2 + 2),
and a late family of 8 who need a warm table with a wheelchair place, like the
reference case. Three lock levels: 97% of seated guests locked, 50%, and none.
Every run's result is re-checked by the independent validator.

    python scripts/scale_benchmark.py --trials 10 > docs/evidence/scale-<date>.json
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import random
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

import ortools  # noqa: E402

from shaadios.model import EventFile, state_from_file  # noqa: E402
from shaadios.solver import solve  # noqa: E402
from shaadios.validator import check_assignment  # noqa: E402

PATTERNS = [[4, 3, 2, 1], [5, 5], [6, 4], [3, 3, 2, 2], [4, 4, 2], [2, 2, 2, 2, 2]]


def make_wedding(places: int, seed: int = 11) -> dict:
    rng = random.Random(seed)
    n_tables = places // 10
    tables, guests = [], []
    for i in range(n_tables):
        tid = f"T{i + 1:03d}"
        warm = "warm" if i % 10 in (0, 1) else ("sheltered" if i % 3 else "draughty")
        tables.append({"id": tid, "capacity": 10, "wheelchairSpaces": 1 if i % 8 == 0 else 0,
                       "warmth": warm, "x": i % 8, "y": i // 8})
    gid = 0

    def add(label, group, table, **kw):
        nonlocal gid
        gid += 1
        guests.append({"id": f"G{gid:04d}", "label": label, "groupId": group, "initialTable": table,
                       "locked": False, "needsWarmth": False, "needsWheelchair": False,
                       "prefersWarmth": False, **kw})
        return guests[-1]

    # The three tables with gaps mirror the reference case: T001 is the only warm table
    # with a wheelchair place and free room.
    add("Dadi", "DADI", "T001", needsWarmth=True)
    add("Companion", "DADI", "T001")
    for k in range(4):
        add(f"Cousin {k + 1}", "COUSINS", "T001")
    for k in range(6):
        add(f"T002 guest {k + 1}", f"T002-A", "T002")
    for k in range(2):
        add(f"Friend {k + 1}", "FRIENDS", "T002", prefersWarmth=True)
    for k in range(8):
        add(f"T003 guest {k + 1}", "T003-A", "T003")
    for t in tables[3:]:
        pattern = rng.choice(PATTERNS)
        for gi, size in enumerate(pattern):
            group = f"{t['id']}-{gi + 1}"
            for k in range(size):
                kw = {}
                if t["warmth"] == "warm" and rng.random() < 0.15:
                    kw["needsWarmth"] = True
                elif rng.random() < 0.2:
                    kw["prefersWarmth"] = True
                add(f"{group} guest {k + 1}", group, t["id"], **kw)
        if t["wheelchairSpaces"]:
            g = next(x for x in guests if x["initialTable"] == t["id"])
            g["needsWheelchair"] = True
    late = []
    for k in range(8):
        late.append(add(f"Late {k + 1}", "LATE", None,
                        needsWarmth=(k == 0), needsWheelchair=(k == 0))["id"])
    # A few sit-apart rules between different groups at different tables.
    seated = [g for g in guests if g["initialTable"]]
    pairs = []
    while len(pairs) < max(2, places // 200):
        a, b = rng.sample(seated, 2)
        if a["groupId"] != b["groupId"] and a["initialTable"] != b["initialTable"]:
            pairs.append([a["id"], b["id"]])
    return {"eventId": f"scale-{places}", "name": f"Fictional {places}-place wedding", "revision": 1,
            "tables": tables, "guests": guests, "separatePairs": pairs, "lateGuestIds": late}


def scenario(raw: dict, locked_share: float, seed: int = 5):
    rng = random.Random(seed)
    ev = json.loads(json.dumps(raw))
    groups = sorted({g["groupId"] for g in ev["guests"] if g["initialTable"]})
    keep_movable = {"COUSINS", "FRIENDS"}
    for grp in groups:
        lock = grp in ("DADI", "T002-A", "T003-A") or (grp not in keep_movable and rng.random() < locked_share)
        for g in ev["guests"]:
            if g["groupId"] == grp:
                g["locked"] = lock
    state = state_from_file(EventFile.model_validate(ev))
    state.confirmedIds += ev["lateGuestIds"]
    return state


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--trials", type=int, default=10)
    ap.add_argument("--time-limit", type=float, default=5.0)
    ap.add_argument("--sizes", default="400,500,1000")
    args = ap.parse_args()
    out = {"hardware": {"processor": platform.processor(), "cpus": os.cpu_count(),
                        "python": platform.python_version(), "ortools": ortools.__version__,
                        "os": platform.platform()},
           "settings": {"timeLimitSeconds": args.time_limit, "workers": 4, "seed": 7},
           "note": "Fictional generated weddings. Lock shares are sampling probabilities. Every returned assignment is independently checked.",
           "scenarios": []}
    for places in (int(x) for x in args.sizes.split(",")):
        raw = make_wedding(places)
        for share, label in ((0.97, "97% of optional groups locked"), (0.5, "50% of optional groups locked"), (0.0, "only required locks")):
            state = scenario(raw, share)
            movable = sum(1 for g in state.guests if g.id in state.confirmed_set() and not g.locked)
            solve(state, args.time_limit)  # warm-up
            runs = []
            for _ in range(args.trials):
                t0 = time.perf_counter()
                r = solve(state, args.time_limit)
                dt = time.perf_counter() - t0
                ok = check_assignment(state, r.assignments)["ok"] if r.assignments else None
                runs.append({"seconds": round(dt, 3), "status": r.status, "moves": r.moves, "valid": ok})
            times = sorted(x["seconds"] for x in runs)
            row = {"places": places, "locks": label, "movableGuests": movable, "trials": len(runs),
                   "medianSeconds": statistics.median(times),
                   "p95Seconds": times[max(0, int(round(0.95 * len(times))) - 1)],
                   "statuses": sorted({x["status"] for x in runs}),
                   "moves": sorted({x["moves"] for x in runs if x["moves"] is not None}),
                   "allValid": bool(runs) and all(x["valid"] is True for x in runs),
                   "runs": runs}
            out["scenarios"].append(row)
            print(f"{places} {label}: movable {movable}, median {row['medianSeconds']}s, "
                  f"p95 {row['p95Seconds']}s, {row['statuses']}, moves {row['moves']}, valid {row['allValid']}",
                  file=sys.stderr)
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
