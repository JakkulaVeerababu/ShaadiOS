"""API flow through the Lambda handler: confirm, propose, approve, stale save, retry."""

import json

import pytest

from shaadios import service
from shaadios.api import lambda_handler

EV = "winter-wedding-demo"


def call(method, path, body=None):
    res = lambda_handler({"httpMethod": method, "path": path,
                          "body": json.dumps(body) if body is not None else None})
    return res["statusCode"], json.loads(res["body"]) if res["body"] else None


@pytest.fixture
def seeded(store, event_file):
    service.seed(event_file)
    return store


def confirm_late(rev=1):
    return call("PATCH", f"/events/{EV}", {"baseRevision": rev,
                                           "command": {"type": "confirmGroup", "groupId": "LATE"}})


def test_full_journey(seeded):
    code, ev = call("GET", f"/events/{EV}")
    assert code == 200 and ev["revision"] == 1
    assert ev["counts"]["assigned"] == 392 and ev["counts"]["waiting"] == 0

    code, ev = confirm_late()
    assert code == 200 and ev["revision"] == 2
    assert ev["counts"] == {**ev["counts"], "confirmed": 400, "assigned": 392, "waiting": 8}

    code, p = call("POST", f"/events/{EV}/proposals", {"baseRevision": 2})
    assert code == 200 and p["status"] == "OPTIMAL" and p["moveCount"] == 6
    assert p["counts"]["unchanged"] == 386 and p["counts"]["firstAssignments"] == 8
    assert p["changedTables"] == ["T01", "T02", "T03"]

    # The approved chart is untouched until approval.
    assert call("GET", f"/events/{EV}")[1]["counts"]["waiting"] == 8

    code, ev = call("POST", f"/events/{EV}/approvals", {"baseRevision": 2, "proposalId": p["proposalId"]})
    assert code == 200 and ev["revision"] == 3 and ev["counts"]["waiting"] == 0
    assert ev["alreadyApplied"] is False

    # Lost response, retry: applied once only.
    code, again = call("POST", f"/events/{EV}/approvals", {"baseRevision": 2, "proposalId": p["proposalId"]})
    assert code == 200 and again["alreadyApplied"] is True and again["revision"] == 3

    code, h = call("GET", f"/events/{EV}/handoff")
    assert code == 200 and h["approvedRevision"] == 3 and len(h["instructions"]) == 3
    blob = json.dumps(h)
    for private in ("needsWarmth", "needsWheelchair", "separate", "locked", "groupId"):
        assert private not in blob


def test_stale_approval_is_rejected_and_lock_survives(seeded):
    confirm_late()
    _, p = call("POST", f"/events/{EV}/proposals", {"baseRevision": 2})  # tab A
    code, ev = call("PATCH", f"/events/{EV}", {"baseRevision": 2,         # tab B
                                               "command": {"type": "lockGroup", "groupId": "FRIENDS"}})
    assert code == 200 and ev["revision"] == 3
    code, err = call("POST", f"/events/{EV}/approvals", {"baseRevision": 2, "proposalId": p["proposalId"]})
    assert code == 409 and err["error"]["details"]["currentRevision"] == 3
    ev = call("GET", f"/events/{EV}")[1]
    assert all(g["locked"] for g in ev["guests"] if g["groupId"] == "FRIENDS")
    assert ev["counts"]["waiting"] == 8

    # Recalculate: impossible, with an explanation and a tested remedy.
    code, p2 = call("POST", f"/events/{EV}/proposals", {"baseRevision": 3})
    assert code == 200 and p2["status"] == "INFEASIBLE" and p2["proposalId"] is None
    assert p2["explanation"]["remedies"][0]["groupId"] == "COUSINS"
    assert "T01" in p2["explanation"]["reasons"][0]["message"]

    # Split requires consent.
    parts = p2["explanation"]["remedies"][0]["parts"]
    code, err = call("PATCH", f"/events/{EV}", {"baseRevision": 3, "command": {
        "type": "splitGroup", "groupId": "COUSINS", "parts": parts}})
    assert code == 422 and err["error"]["code"] == "consentRequired"
    code, ev = call("PATCH", f"/events/{EV}", {"baseRevision": 3, "command": {
        "type": "splitGroup", "groupId": "COUSINS", "parts": parts, "consentConfirmed": True}})
    assert code == 200 and ev["revision"] == 4

    _, p3 = call("POST", f"/events/{EV}/proposals", {"baseRevision": 4})
    assert p3["moveCount"] == 4 and p3["counts"]["unchanged"] == 388
    code, ev = call("POST", f"/events/{EV}/approvals", {"baseRevision": 4, "proposalId": p3["proposalId"]})
    assert code == 200 and ev["counts"]["assigned"] == 400


def test_concurrent_writes_one_wins(seeded):
    a = confirm_late(1)
    b = call("PATCH", f"/events/{EV}", {"baseRevision": 1,
                                        "command": {"type": "lockGroup", "groupId": "FRIENDS"}})
    assert a[0] == 200 and b[0] == 409


def test_tampered_or_foreign_proposal(seeded, event_file):
    confirm_late()
    _, p = call("POST", f"/events/{EV}/proposals", {"baseRevision": 2})
    stored = seeded.get_proposal(EV, p["proposalId"])
    stored["assignments"]["G001"] = "T05"
    stored["proposalId"] = "P-tampered"
    seeded.put_proposal(stored)
    code, err = call("POST", f"/events/{EV}/approvals", {"baseRevision": 2, "proposalId": "P-tampered"})
    assert code == 422 and any(v["kind"] == "brokenLock" for v in err["error"]["details"])

    other = dict(event_file, eventId="other-wedding")
    service.seed(other)
    code, _ = call("POST", "/events/other-wedding/approvals", {"baseRevision": 1, "proposalId": p["proposalId"]})
    assert code == 404


def test_error_codes(seeded):
    assert call("GET", "/events/nope")[0] == 404
    res = lambda_handler({"httpMethod": "POST", "path": f"/events/{EV}/proposals", "body": "{not json"})
    assert res["statusCode"] == 400
    assert call("POST", f"/events/{EV}/proposals", {"baseRevision": "x"})[0] == 422
    assert call("PATCH", f"/events/{EV}", {"baseRevision": 1, "command": {"type": "explode"}})[0] == 422
    assert call("POST", f"/events/{EV}/approvals", {"baseRevision": 1, "proposalId": "P-none"})[0] == 404


def test_timeout_is_not_impossible(confirmed_state, monkeypatch):
    from shaadios import solver
    r = solver.solve(confirmed_state, time_limit=1e-9)
    assert r.status in ("UNKNOWN", "OPTIMAL", "FEASIBLE")  # never reported as INFEASIBLE


def test_local_mode_refuses_cloud_endpoint():
    from shaadios.storage import DynamoStore
    with pytest.raises(RuntimeError):
        DynamoStore("t", "https://dynamodb.ap-south-1.amazonaws.com", local_mode=True)
