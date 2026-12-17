"""The three worked outcomes from the brief, plus tiny cases against exhaustive search."""

import itertools

from shaadios.model import EventState, Guest, Table
from shaadios.moves import build_moves
from shaadios.solver import solve
from shaadios.validator import check_assignment


def ids(state, group):
    return [g.id for g in state.guests if g.groupId == group]


def test_original_chart(state):
    c = check_assignment(state, state.assignments)
    assert c["ok"]
    assert len(state.assignments) == 392
    assert sum(g.locked for g in state.guests) == 386
    assert sum(t.capacity for t in state.tables) - 392 == 8


def test_late_family_six_moves(confirmed_state):
    r = solve(confirmed_state)
    assert r.status == "OPTIMAL" and r.moves == 6
    c = check_assignment(confirmed_state, r.assignments)
    assert c["ok"], c["violations"]
    assert c["counts"] == {"confirmed": 400, "previouslyAssigned": 392, "moved": 6, "unchanged": 386,
                           "firstAssignments": 8, "assignedAfter": 400, "waitingAfter": 0}
    for gid in ids(confirmed_state, "LATE"):
        assert r.assignments[gid] == "T01"
    for gid in ids(confirmed_state, "COUSINS"):
        assert r.assignments[gid] == "T02"
    for gid in ids(confirmed_state, "FRIENDS"):
        assert r.assignments[gid] == "T03"
    order = [(m["from"], m["to"]) for m in build_moves(confirmed_state, r.assignments)]
    assert order == [("T02", "T03"), ("T01", "T02"), (None, "T01")]


def test_cousins_in_pairs_four_moves(confirmed_state):
    s = confirmed_state
    cousins = ids(s, "COUSINS")
    for g in s.guests:
        if g.id in cousins:
            g.groupId = "COUSINS-1" if g.id in cousins[:2] else "COUSINS-2"
    r = solve(s)
    assert r.status == "OPTIMAL" and r.moves == 4
    c = check_assignment(s, r.assignments)
    assert c["ok"] and c["counts"]["unchanged"] == 388
    pair_tables = {r.assignments[cousins[0]], r.assignments[cousins[2]]}
    assert pair_tables == {"T02", "T03"}  # either pair may take either table


def test_friends_locked_is_infeasible(confirmed_state):
    for g in confirmed_state.guests:
        if g.groupId == "FRIENDS":
            g.locked = True
    assert solve(confirmed_state).status == "INFEASIBLE"


def test_warmth_preference_breaks_ties():
    tables = [Table(id="A", capacity=2, warmth="warm"), Table(id="B", capacity=2, warmth="draughty")]
    guests = [Guest(id="g1", label="One", groupId="X", prefersWarmth=True),
              Guest(id="g2", label="Two", groupId="Y")]
    s = EventState(eventId="e", revision=1, tables=tables, guests=guests, separatePairs=[],
                   confirmedIds=["g1", "g2"], assignments={})
    r = solve(s)
    assert r.moves == 0 and r.unmet_preferences == 0 and r.assignments["g1"] == "A"


def brute_force(state: EventState):
    """Exhaustive minimum moves over every guest-to-table assignment that passes the validator."""
    best = None
    confirmed = state.confirmedIds
    for combo in itertools.product([t.id for t in state.tables], repeat=len(confirmed)):
        cand = dict(zip(confirmed, combo))
        c = check_assignment(state, cand)
        if c["ok"]:
            best = c["counts"]["moved"] if best is None else min(best, c["counts"]["moved"])
    return best


def tiny_cases():
    T = lambda i, cap, warm="sheltered", wc=0: Table(id=i, capacity=cap, warmth=warm, wheelchairSpaces=wc)
    G = lambda i, grp, **k: Guest(id=i, label=i, groupId=grp, **k)
    yield EventState(eventId="a", revision=1, tables=[T("A", 3, "warm", 1), T("B", 2), T("C", 2)],
                     guests=[G("d", "D", locked=True), G("c1", "C"), G("c2", "C"), G("f", "F"),
                             G("n1", "N", needsWarmth=True, needsWheelchair=True), G("n2", "N")],
                     separatePairs=[], confirmedIds=["d", "c1", "c2", "f", "n1", "n2"],
                     assignments={"d": "A", "c1": "A", "c2": "A", "f": "B"})
    yield EventState(eventId="b", revision=1, tables=[T("A", 2), T("B", 2), T("C", 1)],
                     guests=[G("x", "X"), G("y", "Y"), G("z", "Z"), G("w", "W")],
                     separatePairs=[["x", "y"]], confirmedIds=["x", "y", "z", "w"],
                     assignments={"x": "A", "y": "B", "z": "A"})
    yield EventState(eventId="c", revision=1, tables=[T("A", 2), T("B", 2)],
                     guests=[G("p", "P", locked=True), G("q", "Q"), G("r1", "R"), G("r2", "R")],
                     separatePairs=[["q", "p"]], confirmedIds=["p", "q", "r1", "r2"],
                     assignments={"p": "A", "q": "B", "r1": "B"})
    yield EventState(eventId="d", revision=1, tables=[T("A", 2), T("B", 1)],
                     guests=[G("a", "S"), G("b", "S"), G("c", "T", locked=True)],
                     separatePairs=[], confirmedIds=["a", "b", "c"], assignments={"c": "A"})


def test_matches_exhaustive_search_on_tiny_cases():
    for s in tiny_cases():
        expected = brute_force(s)
        r = solve(s)
        if expected is None:
            assert r.status == "INFEASIBLE", s.eventId
        else:
            assert r.status == "OPTIMAL" and r.moves == expected, (s.eventId, r.moves, expected)
            assert check_assignment(s, r.assignments)["ok"]
