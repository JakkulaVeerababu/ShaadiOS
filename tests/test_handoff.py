"""The usher's physical handoff is distinct from the approved destination chart."""

import json
from unittest.mock import Mock

import pytest

from shaadios import service, storage
from shaadios.api import lambda_handler
from shaadios.handoff import reconcile


def approve(event, revision):
    p = service.create_proposal(event, {"baseRevision": revision})
    assert p["status"] == "OPTIMAL"
    return service.approve(event, {"proposalId": p["proposalId"], "baseRevision": revision})


def update(event, revision, version, order, status, expected=200):
    response = lambda_handler({
        "httpMethod": "POST", "path": f"/events/{event}/handoff",
        "body": json.dumps({"baseRevision": revision, "progressVersion": version,
                            "order": order, "status": status}),
    })
    assert response["statusCode"] == expected, response["body"]
    return json.loads(response["body"])


@pytest.fixture
def wedding(store, event_file):
    event = service.seed(event_file)["eventId"]
    service.apply_command(event, {"baseRevision": 1, "command": {"type": "confirmGroup", "groupId": "LATE"}})
    assert approve(event, 2)["revision"] == 3
    return event


def test_three_unfinished_steps_survive_unchanged_plan_and_metadata_approval(wedding):
    sheet = service.handoff(wedding)
    assert len(sheet["instructions"]) == 3
    assert sum(len(i["labels"]) for i in sheet["instructions"]) == 14
    assert approve(wedding, 3)["alreadyApplied"]
    assert service.handoff(wedding) == sheet
    update(wedding, 3, 0, 1, "done")
    update(wedding, 3, 1, 2, "acknowledged")
    service.apply_command(wedding, {"baseRevision": 3, "command": {
        "type": "updateGuest", "guestId": "G003", "label": "Riya"}})
    assert approve(wedding, 4)["revision"] == 5
    current = service.handoff(wedding)
    assert current["progressVersion"] == 2
    assert [i["status"] for i in current["instructions"]] == ["done", "acknowledged", "pending"]
    assert "Riya" in current["instructions"][1]["labels"]
    assert current["instructions"][0]["settled"]
    update(wedding, 5, 2, 1, "pending", 422)


def test_steps_cannot_clobber_a_chart_or_another_usher(wedding, store):
    previous = store.get_state(wedding)
    update(wedding, 3, 0, 2, "done", 422)
    update(wedding, 3, 0, 1, "arbitrary", 422)
    claimed = update(wedding, 3, 0, 1, "acknowledged")
    assert claimed["instructions"][0]["status"] == "acknowledged"
    update(wedding, 3, 0, 1, "done", 409)
    update(wedding, 2, 1, 1, "done", 409)
    with pytest.raises(storage.ConflictError):
        store.put_state({**previous, "revision": 4}, 3)
    assert service.handoff(wedding) == claimed
    update(wedding, 3, 1, 1, "done")
    update(wedding, 3, 2, 2, "done")
    update(wedding, 3, 3, 1, "pending", 422)
    update(wedding, 3, 3, 2, "pending")
    assert service.get_event(wedding)["revision"] == 3
    service.apply_command(wedding, {"baseRevision": 3, "command": {
        "type": "updateTable", "tableId": "T01", "warmth": "sheltered"}})
    update(wedding, 4, 4, 2, "done", 409)
    assert service.handoff(wedding)["instructions"] == []


def test_replan_reorders_using_real_positions_and_withdraws_superseded_directions(wedding):
    update(wedding, 3, 0, 1, "done")
    update(wedding, 3, 1, 2, "acknowledged")
    state = service._load(wedding)
    # In this physical rehearsal the venue opens an extra table for the cousins.
    state.tables.append(state.tables[0].model_copy(update={"id": "NEW"}))
    target = state.assignments.copy()
    target.update({g.id: "NEW" for g in state.guests if g.groupId == "COUSINS"})
    steps, revised = reconcile(state, target)
    assert revised
    assert [(s["from"], s["to"], s["status"]) for s in steps] == [
        ("T02", "T03", "done"), ("T01", "NEW", "pending"), (None, "T01", "pending"),
    ]
    assert steps[1]["coordinated"]  # A new destination for a party already being escorted.
    # A later name correction must not erase the warning before the escort finishes.
    corrected = state.model_copy(update={
        "assignments": dict(target), "handoff": steps, "directionsRevised": revised,
    })
    repeated, warning = reconcile(corrected, target)
    assert warning and repeated[1]["coordinated"]
    target.update({g.id: "T01" for g in state.guests if g.groupId == "COUSINS"})
    target.update({g.id: "NEW" for g in state.guests if g.groupId == "LATE"})
    steps, revised = reconcile(state, target)
    assert revised and [(s["from"], s["to"]) for s in steps] == [("T02", "T03"), (None, "NEW")]


def test_duplicate_labels_get_only_invitation_codes_and_no_private_details(store):
    event = service.create_import("scratch", {
        "name": "Evening",
        "tablesCsv": "id,capacity,wheelchairSpaces,warmth\nA,1,1,warm\nB,1,0,warm\n",
        "guestsCsv": "id,label,groupId,needsWheelchair\nG01,Aditi Shah,P,yes\nG02,ADITI  SHAH,Q,no\n",
    })["eventId"]
    approve(event, 1)
    result = service.handoff(event)
    assert {i["to"]: i["labels"] for i in result["instructions"]} == {
        "A": ["Aditi Shah · G01"], "B": ["ADITI  SHAH · G02"],
    }
    for private in ("guestIds", "groupId", "needsWheelchair", "locked", "needsWarmth"):
        assert private not in json.dumps(result)


def test_lost_wheelchair_place_can_invalidate_the_route_but_leave_the_final_chart_valid(store):
    event = service.create_import("scratch", {
        "name": "Hall",
        "tablesCsv": "id,capacity,wheelchairSpaces,warmth\nA,1,1,draughty\nB,2,2,warm\nC,2,1,sheltered\n",
        "guestsCsv": ("id,label,groupId,table,needsWheelchair,needsWarmth,locked\n"
                      "G1,Anita,P,A,yes,yes,no\nG2,Nila,Q,B,yes,no,no\nG3,Dev,Q,C,no,no,yes\n"),
    })["eventId"]
    approve(event, 1)
    assert [s["from"] for s in service.handoff(event)["instructions"]] == ["A", "B"]
    edited = service.apply_command(event, {"baseRevision": 2, "command": {
        "type": "updateTable", "tableId": "B", "wheelchairSpaces": 1}})
    assert not edited["attention"]  # At the destination only Anita will need a wheelchair place at B.
    assert service.handoff(event)["paused"]
    update(event, 3, 0, 1, "done", 409)
    approve(event, 3)
    sheet = service.handoff(event)
    assert not sheet["paused"] and sheet["revised"]
    assert [s["from"] for s in sheet["instructions"]] == ["B", "A"]  # Nila must leave first.
    update(event, 4, 0, 1, "done")


def test_dynamodb_progress_checks_chart_and_progress_versions():
    db = storage.DynamoStore.__new__(storage.DynamoStore)
    db.table, db.client = "local-test", Mock()
    state = {"eventId": "sample", "revision": 3, "progressVersion": 1}
    db.put_state(state, 3, expected_progress=0)
    tick = db.client.put_item.call_args.kwargs
    assert tick["Item"]["progressVersion"] == {"N": "1"}
    assert tick["ExpressionAttributeValues"] == {":expected": {"N": "3"}, ":progress": {"N": "0"}}
    assert "attribute_not_exists(progressVersion)" in tick["ConditionExpression"]
    db.put_state({**state, "revision": 4}, 3)
    chart = db.client.put_item.call_args.kwargs
    assert chart["ConditionExpression"] == "revision = :expected AND progressVersion = :progress"
    assert chart["ExpressionAttributeValues"][":progress"] == {"N": "1"}
