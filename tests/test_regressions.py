"""Planner edge cases beyond the fictional 400-person wedding."""

from shaadios.explain import explain
from shaadios.model import EventState, Guest, Table, split_group_ids
from shaadios.moves import build_moves
from shaadios.solver import solve
from shaadios.validator import check_assignment


def table(tid, places, access=0, warmth="sheltered"):
    return Table(id=tid, capacity=places, wheelchairSpaces=access, warmth=warmth)


def guest(gid, party=None, **kwargs):
    return Guest(id=gid, label=gid, groupId=party or gid, **kwargs)


def wedding(tables, guests, chart=None, separate=None):
    return EventState(eventId="custom", revision=1, tables=tables, guests=guests,
                      separatePairs=separate or [], confirmedIds=[g.id for g in guests],
                      assignments=chart or {})


def test_reunite_partially_locked_group_counts_moves_and_first_assignments():
    ev = wedding([table("A", 3), table("B", 1)],
                 [guest("a", "party", locked=True), guest("b", "party"), guest("c", "party")],
                 {"a": "A", "b": "B"})
    plan = solve(ev)
    assert plan.status == "OPTIMAL"
    assert plan.moves == plan.stats["lowerBound"] == 1
    assert plan.assignments == {"a": "A", "b": "A", "c": "A"}
    check = check_assignment(ev, plan.assignments)
    assert check["ok"] and check["movedGuestIds"] == ["b"] and check["firstAssignmentIds"] == ["c"]
    assert "Reunites" in build_moves(ev, plan.assignments)[0]["reason"]


def test_table_id_does_not_conflict_with_solver_internals():
    ev = wedding([table("__CONFLICT__", 1)], [guest("a", locked=True)], {"a": "__CONFLICT__"})
    assert solve(ev).status == "OPTIMAL"


def test_large_plan_replaces_earlier_hints_before_optimising_preferences():
    # 46 x 46 decisions trigger the neighbourhood hint. One new arrival
    # prefers warmth and can have the spare warm spot without moving anyone.
    guests = [guest(str(i)) for i in range(45)] + [guest("arrival", prefersWarmth=True)]
    tables = [table(str(i), 1) for i in range(45)] + [table("warm", 1, warmth="warm")]
    ev = wedding(tables, guests, {str(i): str(i) for i in range(45)})
    result = solve(ev, workers=1)
    assert result.stats["warmStart"] == result.moves == 0
    assert result.status == result.comfort_status == "OPTIMAL"
    assert result.unmet_preferences == 0 and result.assignments["arrival"] == "warm"
    assert solve(ev, time_limit=1e-8).status == "UNKNOWN"


def test_usher_waits_for_accessible_space_even_with_an_empty_chair():
    ev = wedding([table(t, 2, access=1) for t in "ABC"],
                 [guest("a", needsWheelchair=True), guest("b", needsWheelchair=True)],
                 {"a": "A", "b": "B"})
    moves = build_moves(ev, {"a": "B", "b": "C"})
    assert [m["from"] for m in moves] == ["B", "A"]
    assert not any(m["coordinated"] for m in moves)
    swap = build_moves(ev, {"a": "B", "b": "A"})
    assert all(m["coordinated"] for m in swap)


def test_usher_respects_separation_during_intermediate_steps():
    ev = wedding([table(t, 2) for t in "ABC"], [guest("a"), guest("b")],
                 {"a": "A", "b": "B"}, [["a", "b"]])
    moves = build_moves(ev, {"a": "B", "b": "C"})
    assert [m["from"] for m in moves] == ["B", "A"]


def test_explain_locked_separation_only_offers_release_that_actually_works():
    ev = wedding([table("A", 2, warmth="warm"), table("B", 1)],
                 [guest("a", locked=True, needsWarmth=True), guest("b", locked=True)],
                 {"a": "A", "b": "A"}, [["a", "b"]])
    assert solve(ev).status == "INFEASIBLE"
    report = explain(ev)
    assert report["reasons"][0]["kind"] == "lockedSeparation"
    assert [r["groupIds"] for r in report["remedies"]] == [["b"]]
    assert all(g.locked for g in ev.guests)


def test_wheelchair_contention_reports_the_limited_resource():
    ev = wedding([table("A", 3, 1, "warm"), table("B", 2, 1)],
                 [guest(g, needsWheelchair=True, needsWarmth=True) for g in "ab"])
    assert solve(ev).status == "INFEASIBLE"
    msg = explain(ev)["reasons"][0]["message"]
    assert "2 wheelchair places needed with 1 available" in msg


def test_split_uses_unique_ids_and_includes_all_party_members_or_is_skipped():
    ev = wedding([table("A", 2), table("B", 2), table("C", 1)],
                 [guest(g, "X") for g in "abcd"] + [guest("e", "X-1", locked=True)], {"e": "C"})
    assert solve(ev).status == "INFEASIBLE"
    assert split_group_ids(ev, "X", 2) == ["X-2", "X-3"]
    assert all(len(gid) <= 64 for gid in split_group_ids(ev, "g" * 64, 12))
    remedy, = explain(ev)["remedies"]
    assert remedy["parts"] == [["a", "b"], ["c", "d"]]
    ev.guests.append(guest("pending", "X"))
    assert not explain(ev)["remedies"]
