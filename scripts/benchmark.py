"""Warm-trial timing for the reference scenarios. Records every run, including failures.

    python scripts/benchmark.py --trials 20 > docs/evidence/benchmark-<date>.json
"""

from __future__ import annotations

import argparse
import json
import os
import platform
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


def scenarios():
    ev = EventFile.model_validate(json.loads((ROOT / "examples" / "wedding-400.json").read_text()))
    base = state_from_file(ev)
    late = base.model_copy(deep=True)
    late.confirmedIds += ev.lateGuestIds
    yield "zero-change (original 392)", base
    yield "late family, 6 moves", late
    pairs = late.model_copy(deep=True)
    for i, g in enumerate(x for x in pairs.guests if x.groupId == "COUSINS"):
        g.groupId = "COUSINS-1" if i < 2 else "COUSINS-2"
    yield "cousins in pairs, 4 moves", pairs
    locked = late.model_copy(deep=True)
    for g in locked.guests:
        if g.groupId == "FRIENDS":
            g.locked = True
    yield "friends locked, impossible", locked
    loose = late.model_copy(deep=True)
    for g in loose.guests:
        if g.initialTable and g.initialTable not in ("T01",) and not g.needsWheelchair:
            g.locked = False
    yield "crowded, few locks (~390 movable)", loose


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--trials", type=int, default=20)
    ap.add_argument("--time-limit", type=float, default=5.0)
    args = ap.parse_args()
    out = {"hardware": {"machine": platform.machine(), "processor": platform.processor(),
                        "cpus": os.cpu_count(), "python": platform.python_version(),
                        "ortools": ortools.__version__, "os": platform.platform()},
           "settings": {"timeLimitSeconds": args.time_limit, "workers": 4, "seed": 7},
           "scenarios": []}
    for name, state in scenarios():
        movable = sum(1 for g in state.guests if g.id in state.confirmed_set() and not g.locked)
        solve(state, args.time_limit)  # warm-up, not recorded
        runs = []
        for _ in range(args.trials):
            t0 = time.perf_counter()
            r = solve(state, args.time_limit)
            dt = time.perf_counter() - t0
            ok = check_assignment(state, r.assignments)["ok"] if r.assignments else None
            runs.append({"seconds": round(dt, 4), "status": r.status, "moves": r.moves, "valid": ok})
        times = sorted(x["seconds"] for x in runs)
        out["scenarios"].append({
            "name": name, "movableGuests": movable, "trials": len(runs),
            "medianSeconds": statistics.median(times),
            "p95Seconds": times[max(0, int(round(0.95 * len(times))) - 1)],
            "timeouts": sum(1 for x in runs if x["status"] == "UNKNOWN"),
            "statuses": sorted({x["status"] for x in runs}),
            "runs": runs,
        })
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
