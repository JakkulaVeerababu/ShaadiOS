"""A fictional 1,000-place wedding still gets a valid repair within the time limit."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from scale_benchmark import make_wedding, scenario  # noqa: E402

from shaadios.solver import solve  # noqa: E402
from shaadios.validator import check_assignment  # noqa: E402


def test_thousand_guests_nothing_locked_returns_a_checked_plan():
    state = scenario(make_wedding(1000), 0.0)
    r = solve(state, time_limit=5.0)
    assert r.status in ("OPTIMAL", "FEASIBLE")
    check = check_assignment(state, r.assignments)
    assert check["ok"] and check["counts"]["assignedAfter"] == 1000
    assert check["counts"]["moved"] == r.moves == 6
    assert r.seconds < 6.5
