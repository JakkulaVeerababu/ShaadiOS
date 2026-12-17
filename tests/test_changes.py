"""'Build next' workflows: cancellations and venue changes reuse the same repair flow."""

import json

import pytest

from shaadios import service
from shaadios.api import lambda_handler

EV = "winter-wedding-demo"


def call(method, path, body=None):
    res = lambda_handler({"httpMethod": method, "path": path,
                          "body": json.dumps(body) if body is not None else None})
    return res["statusCode"], json.loads(res["body"]) if res["body"] else None


def patch(rev, command):
    return call("PATCH", f"/events/{EV}", {"baseRevision": rev, "command": command})


def propose(rev):
    return call("POST", f"/events/{EV}/proposals", {"baseRevision": rev})


@pytest.fixture
def seeded(store, event_file):
    service.seed(event_file)
    return store


def test_cancellation_frees_places_and_lowers_disruption(seeded):
    patch(1, {"type": "confirmGroup", "groupId": "LATE"})
    code, ev = patch(2, {"type": "cancelGroup", "groupId": "FRIENDS"})
    assert code == 200 and ev["revision"] == 3
    assert ev["counts"]["confirmed"] == 398 and ev["counts"]["assigned"] == 390
    code, p = propose(3)
    # The cousins can now go straight to T02: four moves instead of six.
    assert p["status"] == "OPTIMAL" and p["moveCount"] == 4
    assert p["counts"]["unchanged"] == 386 and p["counts"]["waitingAfter"] == 0
    code, ev = call("POST", f"/events/{EV}/approvals", {"baseRevision": 3, "proposalId": p["proposalId"]})
    assert code == 200 and ev["counts"]["assigned"] == 398


def test_cancel_unconfirmed_group_is_rejected(seeded):
    code, err = patch(1, {"type": "cancelGroup", "groupId": "LATE"})
    assert code == 422 and err["error"]["code"] == "notConfirmed"


def test_heater_failure_flags_settled_guest_and_offers_tested_release(seeded):
    code, ev = patch(1, {"type": "updateTable", "tableId": "T01", "warmth": "sheltered"})
    assert code == 200 and ev["revision"] == 2
    flagged = [a for a in ev["attention"] if a["table"] == "T01" and a["kind"] == "warmth"]
    assert flagged and flagged[0]["locked"] and flagged[0]["guestIds"] == ["G001"]
    # The approved chart is unchanged: nothing moves without an approved plan.
    assert ev["counts"]["assigned"] == 392
    code, p = propose(2)
    assert p["status"] == "INFEASIBLE" and p["proposalId"] is None
    assert any(r["kind"] == "lockedNotWarm" for r in p["explanation"]["reasons"])
    remedy = next(r for r in p["explanation"]["remedies"] if r["kind"] == "unlockGroups")
    assert remedy["groupIds"] == ["DADI"] and remedy["movesIfApplied"] == 2
    # The organiser releases the promise; Dadi and her companion go to warm T02.
    patch(2, {"type": "unlockGroup", "groupId": "DADI"})
    code, p = propose(3)
    assert p["status"] == "OPTIMAL" and p["moveCount"] == 2
    assert p["assignments"]["G001"] == p["assignments"]["G002"]
    assert p["assignments"]["G001"] in {"T02", "T08", "T09"}


def test_heater_failure_with_late_family_has_no_untested_remedy(seeded):
    patch(1, {"type": "confirmGroup", "groupId": "LATE"})
    patch(2, {"type": "updateTable", "tableId": "T01", "warmth": "draughty"})
    code, p = propose(3)
    assert p["status"] == "INFEASIBLE"
    kinds = {r["kind"] for r in p["explanation"]["reasons"]}
    assert {"lockedNotWarm", "noEligibleTable"} <= kinds
    assert p["explanation"]["remedies"] == []


def test_closed_table_needs_its_guests_rehomed(seeded):
    code, ev = patch(1, {"type": "updateTable", "tableId": "T03", "capacity": 0})
    assert any(a["kind"] == "capacity" and a["table"] == "T03" for a in ev["attention"])
    code, p = propose(2)
    assert p["status"] == "INFEASIBLE"
    assert any(r["kind"] == "lockedOverCapacity" for r in p["explanation"]["reasons"])


def test_update_table_validation(seeded):
    assert patch(1, {"type": "updateTable", "tableId": "T99", "warmth": "warm"})[0] == 404
    assert patch(1, {"type": "updateTable", "tableId": "T01"})[0] == 422
    assert patch(1, {"type": "updateTable", "tableId": "T01", "capacity": 0})[0] == 422  # 1 wheelchair place > 0
    assert patch(1, {"type": "updateTable", "tableId": "T01", "capacity": -1})[0] == 422
