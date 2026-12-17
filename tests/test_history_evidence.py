"""Activity history and solver evidence returned with each proposal."""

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


def test_history_records_each_saved_change_newest_first(seeded):
    call("PATCH", f"/events/{EV}", {"baseRevision": 1, "command": {"type": "confirmGroup", "groupId": "LATE"}})
    _, p = call("POST", f"/events/{EV}/proposals", {"baseRevision": 2})
    _, approved = call("POST", f"/events/{EV}/approvals", {"baseRevision": 2, "proposalId": p["proposalId"]})
    kinds = [h["kind"] for h in approved["history"]]
    assert kinds == ["approve", "confirm", "seed"]
    assert [h["revision"] for h in approved["history"]] == [3, 2, 1]
    assert approved["history"][0]["text"] == "Approved a plan: 6 existing guests move, 8 first seats."
    assert approved["history"][1]["text"] == "Confirmed Sharma family (8 people); waiting for a table."


def test_rejected_writes_leave_no_history(seeded):
    call("PATCH", f"/events/{EV}", {"baseRevision": 1, "command": {"type": "confirmGroup", "groupId": "LATE"}})
    status, _ = call("PATCH", f"/events/{EV}", {"baseRevision": 1, "command": {"type": "lockGroup", "groupId": "FRIENDS"}})
    assert status == 409
    _, ev = call("GET", f"/events/{EV}")
    assert [h["kind"] for h in ev["history"]] == ["confirm", "seed"]


def test_history_never_contains_private_needs(seeded):
    call("PATCH", f"/events/{EV}", {"baseRevision": 1, "command": {"type": "updateTable", "tableId": "T01", "warmth": "draughty"}})
    _, ev = call("GET", f"/events/{EV}")
    text = json.dumps(ev["history"]).lower()
    for word in ("requires", "needs", "dadi"):
        assert word not in text


def test_history_is_capped(seeded):
    rev = 1
    for _ in range(service.HISTORY_LIMIT + 5):
        _, ev = call("PATCH", f"/events/{EV}", {"baseRevision": rev, "command": {"type": "lockGroup", "groupId": "FRIENDS"}})
        rev = ev["revision"]
        _, ev = call("PATCH", f"/events/{EV}", {"baseRevision": rev, "command": {"type": "unlockGroup", "groupId": "FRIENDS"}})
        rev = ev["revision"]
    assert len(ev["history"]) == service.HISTORY_LIMIT
    assert ev["history"][0]["revision"] == rev


def test_evidence_proves_the_minimum_and_lists_independent_checks(seeded):
    call("PATCH", f"/events/{EV}", {"baseRevision": 1, "command": {"type": "confirmGroup", "groupId": "LATE"}})
    _, p = call("POST", f"/events/{EV}/proposals", {"baseRevision": 2})
    e = p["evidence"]
    assert p["status"] == "OPTIMAL" and e["lowerBound"] == p["moveCount"] == 6
    assert e["lockedGroups"] + e["movableGroups"] == e["groups"]
    assert e["decisions"] + e["ruledOut"] == e["movableGroups"] * e["tables"]
    assert all(c["ok"] for c in e["checks"])
    by_rule = {c["rule"]: c["checked"] for c in e["checks"]}
    assert by_rule["everyone"] == 400 and by_rule["capacity"] == 40
