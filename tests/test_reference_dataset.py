"""Cross-check against the design document's own dataset and expected results.

The expected numbers were written before the solver existed. The number of distinct
optimal table plans is counted here by brute force using only the independent validator.
"""

import itertools
import json
from pathlib import Path

import pytest

from shaadios.model import EventFile, state_from_file
from shaadios.solver import solve
from shaadios.validator import check_assignment

REF = Path(__file__).resolve().parents[1] / "examples" / "reference"
EXPECTED = json.loads((REF / "expected-results.json").read_text(encoding="utf-8"))


def scenario_state(overrides):
    raw = json.loads((REF / "wedding-400.json").read_text(encoding="utf-8"))
    for o in overrides:
        for g in raw["guests"]:
            if g["id"] in o["guestIds"]:
                if "groupId" in o:
                    g["groupId"] = o["groupId"]
                if "locked" in o:
                    g["locked"] = o["locked"]
    state = state_from_file(EventFile.model_validate(raw))
    state.confirmedIds += [i for i in raw["lateGuestIds"] if i not in state.confirmedIds]
    return state


def brute_force_optimal_plans(state):
    """Every valid placement of the movable groups over tables with free places."""
    guests = state.guest_map()
    movable = sorted({g.groupId for g in state.guests if g.id in state.confirmed_set() and not g.locked})
    fixed = {gid: t for gid, t in state.assignments.items() if guests[gid].locked}
    used = {}
    for t in fixed.values():
        used[t] = used.get(t, 0) + 1
    open_tables = [t.id for t in state.tables if t.capacity - used.get(t.id, 0) > 0]
    members = {gr: [g.id for g in state.guests if g.groupId == gr and g.id in state.confirmed_set()] for gr in movable}
    best, plans = None, []
    for choice in itertools.product(open_tables, repeat=len(movable)):
        cand = dict(fixed)
        for gr, t in zip(movable, choice):
            for m in members[gr]:
                cand[m] = t
        res = check_assignment(state, cand)
        if not res["ok"]:
            continue
        moved = res["counts"]["moved"]
        if best is None or moved < best:
            best, plans = moved, [choice]
        elif moved == best:
            plans.append(choice)
    return best, len(plans)


@pytest.mark.parametrize("sc", EXPECTED["scenarios"], ids=lambda s: s["name"])
def test_reference_scenario(sc):
    state = scenario_state(sc["overrides"])
    result = solve(state)
    assert result.status == sc["result"]
    best, count = brute_force_optimal_plans(state)
    assert count == sc["optimalTablePlans"]
    if sc["result"] != "OPTIMAL":
        assert best is None
        return
    assert result.moves == best == sc["minimumMoves"]
    check = check_assignment(state, result.assignments)
    assert check["ok"]
    assert check["counts"]["unchanged"] == sc["unchangedExistingGuests"]
    assert check["counts"]["assignedAfter"] == sc["seated"]
