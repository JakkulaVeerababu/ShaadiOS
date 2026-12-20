"""Guest and rule editing: needs, walk-ins, separations, and planning a chart from scratch."""

import json

import pytest

from shaadios import service
from shaadios.api import lambda_handler
from shaadios.model import EventFile, state_from_file
from shaadios.solver import solve
from shaadios.validator import check_assignment

EV = "winter-wedding-demo"


def call(method, path, body=None):
    res = lambda_handler({"httpMethod": method, "path": path,
                          "body": json.dumps(body) if body is not None else None})
    return res["statusCode"], json.loads(res["body"]) if res["body"] else None


def patch(rev, command):
    return call("PATCH", f"/events/{EV}", {"baseRevision": rev, "command": command})


@pytest.fixture
def seeded(store, event_file):
    service.seed(event_file)
    return store


def test_new_wheelchair_need_is_flagged_explained_and_repaired(seeded):
    status, ev = patch(1, {"type": "updateGuest", "guestId": "G025", "needsWheelchair": True})
    assert status == 200 and ev["revision"] == 2
    assert ev["history"][0] == {**ev["history"][0], "revision": 2, "kind": "guest"}
    assert "wheelchair" not in ev["history"][0]["text"]  # the log never names a need
    flagged = [a for a in ev["attention"] if a["kind"] == "wheelchair"]
    assert flagged and "G025" in flagged[0]["guestIds"]
    _, p = call("POST", f"/events/{EV}/proposals", {"baseRevision": 2})
    assert p["status"] == "INFEASIBLE"
    remedy = p["explanation"]["remedies"][0]
    assert remedy["kind"] == "unlockGroups" and remedy["movesIfApplied"] >= 1
    rev = 2
    for gid in remedy["groupIds"]:
        _, ev = patch(rev, {"type": "unlockGroup", "groupId": gid})
        rev = ev["revision"]
    _, p = call("POST", f"/events/{EV}/proposals", {"baseRevision": rev})
    assert p["status"] == "OPTIMAL" and p["moveCount"] == remedy["movesIfApplied"]


def test_walk_in_joins_a_party_and_waits(seeded):
    status, ev = patch(1, {"type": "addGuest", "label": "Arjun Mehra", "groupId": "COUSINS"})
    assert status == 200
    new = [g for g in ev["guests"] if g["label"] == "Arjun Mehra"][0]
    assert new["confirmed"] and new["table"] is None and ev["counts"]["waiting"] == 1
    _, p = call("POST", f"/events/{EV}/proposals", {"baseRevision": 2})
    assert p["status"] == "OPTIMAL"
    tables = {p["assignments"][g["id"]] for g in ev["guests"] if g["groupId"] == "COUSINS"}
    assert len(tables) == 1  # the walk-in sits with the cousins


def test_walk_in_as_new_party(seeded):
    _, ev = patch(1, {"type": "addGuest", "label": "Kiran Zachariah", "newGroupName": "Zachariah family",
                      "prefersWarmth": True})
    g = [x for x in ev["guests"] if x["label"] == "Kiran Zachariah"][0]
    assert ev["groupNames"][g["groupId"]] == "Zachariah family"
    status, _ = patch(2, {"type": "addGuest", "label": "X", "groupId": "COUSINS", "newGroupName": "Y"})
    assert status == 422


def test_walk_in_cannot_join_even_a_partly_locked_party(store, event_file):
    cousins = [g for g in event_file["guests"] if g["groupId"] == "COUSINS"]
    cousins[-1]["locked"] = True
    service.seed(event_file)
    before = service.get_event(EV)
    walk_in = {"type": "addGuest", "label": "Arjun", "groupId": "COUSINS"}
    status, err = patch(1, walk_in)
    assert status == 422 and err["error"]["code"] == "groupLocked"
    assert "unlock" in err["error"]["message"] and "separate party" in err["error"]["message"]
    assert service.get_event(EV) == before

    assert patch(1, {"type": "unlockGroup", "groupId": "COUSINS"})[0] == 200
    status, ev = patch(2, walk_in)
    assert status == 200 and ev["counts"]["waiting"] == 1 and ev["revision"] == 3


def test_separation_rules_add_remove_and_reject_contradictions(seeded):
    status, ev = patch(1, {"type": "addSeparation", "guestIds": ["G003", "G013"]})
    assert status == 200 and ["G003", "G013"] in ev["separatePairs"]
    status, _ = patch(2, {"type": "addSeparation", "guestIds": ["G013", "G003"]})
    assert status == 422  # already present, either order
    status, err = patch(2, {"type": "addSeparation", "guestIds": ["G003", "G004"]})
    assert status == 422 and err["error"]["code"] == "contradictoryInput"  # same party
    status, ev = patch(2, {"type": "removeSeparation", "guestIds": ["G013", "G003"]})
    assert status == 200 and ["G003", "G013"] not in ev["separatePairs"]


def test_unknown_guest_and_no_change(seeded):
    assert patch(1, {"type": "updateGuest", "guestId": "NOPE", "needsWarmth": True})[0] == 404
    assert patch(1, {"type": "updateGuest", "guestId": "G001", "needsWarmth": True})[0] == 422


def test_whole_chart_from_scratch(event_file):
    """Initial plan generation: nobody seated yet, everyone confirmed."""
    raw = json.loads(json.dumps(event_file))
    for g in raw["guests"]:
        g["initialTable"], g["locked"] = None, False
    state = state_from_file(EventFile.model_validate(raw))
    state.confirmedIds = [g["id"] for g in raw["guests"]]
    res = solve(state, time_limit=20)
    assert res.status in ("OPTIMAL", "FEASIBLE")
    check = check_assignment(state, res.assignments)
    assert check["ok"] and check["counts"]["assignedAfter"] == 400 and res.moves == 0
