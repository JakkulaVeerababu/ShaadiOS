"""Manual changes preview a single exact assignment and use the normal approval path."""

import json

import pytest

from shaadios import service
from shaadios.api import lambda_handler


def post(event_id, manual, revision=1, expected=200):
    response = lambda_handler({
        "httpMethod": "POST", "path": f"/events/{event_id}/proposals",
        "body": json.dumps({"baseRevision": revision, "manual": manual}),
    })
    assert response["statusCode"] == expected, response["body"]
    data = json.loads(response["body"])
    return data if expected == 200 else data["error"]


def approve(proposal):
    return service.approve(proposal["eventId"], {
        "baseRevision": proposal["baseRevision"], "proposalId": proposal["proposalId"],
    })


@pytest.fixture
def chart(store):
    return service.seed({
        "eventId": "circle",
        "tables": [
            {"id": "A", "capacity": 2, "wheelchairSpaces": 1, "warmth": "warm"},
            {"id": "B", "capacity": 2, "wheelchairSpaces": 1, "warmth": "warm"},
            {"id": "C", "capacity": 2, "warmth": "sheltered"},
            {"id": "D", "capacity": 3, "warmth": "warm"},
        ],
        "guests": [
            {"id": "1", "label": "One", "groupId": "X", "initialTable": "A", "needsWheelchair": True},
            {"id": "2", "label": "Two", "groupId": "X", "initialTable": "A", "needsWarmth": True},
            {"id": "3", "label": "Three", "groupId": "Y", "initialTable": "B", "prefersWarmth": True},
            {"id": "4", "label": "Four", "groupId": "Y", "initialTable": "B"},
            {"id": "5", "label": "Five", "groupId": "P", "initialTable": "D", "locked": True},
            {"id": "6", "label": "Six", "groupId": "Z"},
        ],
        "lateGuestIds": ["6"], "separatePairs": [["3", "5"]],
    })["eventId"]


def test_manual_preview_is_not_a_commit_or_an_optimisation(chart):
    original = service.get_event(chart)
    plan = post(chart, {"groupId": "Y", "tableId": "C"})
    assert plan["status"] == "FEASIBLE" and not plan["provenMinimum"]
    assert plan["moveCount"] == 2 and plan["unmetPreferences"] == 1
    assert plan["evidence"]["workers"] == 0 and plan["evidence"]["lowerBound"] is None
    assert len(plan["evidence"]["checks"]) == 7 and all(c["ok"] for c in plan["evidence"]["checks"])
    assert plan["assignments"] == {"1": "A", "2": "A", "3": "C", "4": "C", "5": "D"}
    assert service.get_event(chart) == original
    assert not service.handoff(chart)["instructions"]
    assert approve(plan)["revision"] == 2
    assert approve(plan)["alreadyApplied"]
    assert service.handoff(chart)["instructions"][0]["to"] == "C"


def test_manual_swap_on_two_full_tables_uses_coordinated_moves(chart):
    plan = post(chart, {"groupId": "X", "tableId": "B", "swapGroupId": "Y"})
    assert plan["moveCount"] == 4 and plan["counts"]["firstAssignments"] == 0
    assert plan["assignments"] == {"1": "B", "2": "B", "3": "A", "4": "A", "5": "D"}
    assert all(m["coordinated"] for m in plan["moves"])
    approve(plan)
    directions = service.handoff(chart)["instructions"]
    assert len(directions) == 2 and all(step["coordinated"] for step in directions)


@pytest.mark.parametrize(("manual", "clue"), [
    ({"groupId": "Y", "tableId": "B"}, "already"),
    ({"groupId": "missing", "tableId": "B"}, "guest list"),
    ({"groupId": "Y", "tableId": "missing"}, "open"),
    ({"groupId": "Y", "tableId": "C", "swapGroupId": "X"}, "other party"),
    ({"groupId": "Y", "tableId": "D", "swapGroupId": "P"}, "promised"),
    ({"groupId": "P", "tableId": "C"}, "promised"),
    ({"groupId": "Z", "tableId": "C"}, "RSVP"),
    ({"groupId": "X", "tableId": "B"}, "places"),
    ({"groupId": "X", "tableId": "C"}, "warm"),
    ({"groupId": "X", "tableId": "D"}, "wheelchair"),
    ({"groupId": "Y", "tableId": "D"}, "apart"),
    ({"groupId": "Y", "tableId": "C", "swapGroupId": None}, "destination"),
    (None, "destination"),
])
def test_invalid_manual_changes_never_publish(chart, manual, clue, store):
    before = dict(store._items)
    error = post(chart, manual, expected=422)
    assert error["code"] == "invalidManualMove" and clue in error["message"]
    assert store._items == before


def test_unsupported_parameters_and_direct_assignments_rejected(chart):
    invalid = {"groupId": "Y", "tableId": "C", "assignments": {"1": "D"}}
    assert post(chart, invalid, expected=422)["code"] == "invalidFields"


def test_waiting_party_can_take_vacancies_but_cannot_swap(chart):
    service.apply_command(chart, {"baseRevision": 1, "command": {"type": "confirmGroup", "groupId": "Z"}})
    move = {"groupId": "Z", "tableId": "C"}
    assert "waiting" in post(chart, {"groupId": "Y", "tableId": "C"}, 2, 422)["message"]
    assert "waiting" in post(chart, {**move, "swapGroupId": "X"}, 2, 422)["message"]
    plan = post(chart, move, 2)
    assert plan["moveCount"] == 0 and plan["counts"]["firstAssignments"] == 1
    assert approve(plan)["counts"]["waiting"] == 0


def test_stale_manual_approval_and_creation_rejected(chart):
    move = {"groupId": "Y", "tableId": "C"}
    plan = post(chart, move)
    service.apply_command(chart, {"baseRevision": 1, "command": {"type": "lockGroup", "groupId": "Y"}})
    assert post(chart, move, expected=409)["code"] == "staleRevision"
    with pytest.raises(service.ApiError) as exc:
        approve(plan)
    assert exc.value.status == 409
    assert not service.handoff(chart)["instructions"]


def test_mixed_origin_or_attendance_rejected(chart):
    service.apply_command(chart, {"baseRevision": 1, "command": {
        "type": "addGuest", "groupId": "Y", "label": "Walk-in"}})
    assert "mixed" in post(chart, {"groupId": "Y", "tableId": "C"}, 2, 422)["message"]


def test_both_demo_options_are_available(store, event_file):
    event = service.seed(event_file)["eventId"]
    assert post(event, {"groupId": "FRIENDS", "tableId": "T03"})["moveCount"] == 2
    assert post(event, {"groupId": "COUSINS", "tableId": "T02", "swapGroupId": "FRIENDS"})["moveCount"] == 6
    assert post(event, {"groupId": "COUSINS", "tableId": "T02"}, expected=422)["code"] == "invalidManualMove"
