"""Browser imports create isolated weddings. Ushers only see current, approved instructions."""

import json
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from botocore.exceptions import ClientError

from shaadios import service, storage
from shaadios.api import lambda_handler
from shaadios.csv_import import export

BASE = "/events/winter-wedding-demo"
CREATE = BASE + "/imports/create"
TABLES = "id,capacity,wheelchairSpaces,warmth\nA,3,1,warm\nB,3,0,sheltered\n"
GUESTS = "id,label,groupId,table,needsWheelchair\n1,Amal,P,,yes\n2,Arun,P,,no\n3,Meena,Q,,no\n"
IMPORT = {"name": "  Evening reception  ", "tablesCsv": TABLES, "guestsCsv": GUESTS}


def request(path, body=None, *, method="POST", status=200):
    response = lambda_handler({"httpMethod": method, "path": path, "body": json.dumps(body)})
    result = json.loads(response["body"])
    assert response["statusCode"] == status, result
    return result


def approve(path, rev):
    proposal = request(path + "/proposals", {"baseRevision": rev})
    assert proposal["status"] == "OPTIMAL"
    return request(path + "/approvals", {"baseRevision": rev, "proposalId": proposal["proposalId"]})


def test_import_plan_approve_reload_in_isolated_file(store, tmp_path, event_file):
    filename = tmp_path / "events.json"
    storage.set_store(storage.FileStore(filename))
    original = service.seed(event_file)
    imported = request(CREATE, IMPORT, status=201)
    event_id = imported["eventId"]
    assert event_id != original["eventId"] and imported["name"] == "Evening reception"
    assert imported["counts"] == {"places": 6, "waiting": 3, "confirmed": 3,
                                  "assigned": 0, "pending": 0, "locked": 0}
    chart = approve("/events/" + event_id, 1)
    assert chart["counts"]["assigned"] == 3
    assert [g["table"] for g in chart["guests"][:2]] == ["A", "A"]
    storage.set_store(storage.FileStore(filename))
    assert service.get_event(event_id)["revision"] == 2
    assert service.get_event(original["eventId"]) == original


def test_pending_option_leaves_late_family_unconfirmed(store, event_file):
    tables, guests = export(event_file)
    view = request(CREATE, {**IMPORT, "tablesCsv": tables, "guestsCsv": guests,
                            "confirmUnseated": False}, status=201)
    assert view["counts"]["confirmed"] == 392 and view["counts"]["pending"] == 8
    assert view["counts"]["waiting"] == 0 and view["revision"] == 1
    assert store.get_state(event_file["eventId"]) is None


def test_concurrent_creation_never_overwrites_an_existing_id(store, monkeypatch):
    monkeypatch.setattr(service, "uuid", SimpleNamespace(uuid4=lambda: SimpleNamespace(hex="same")))
    def create(name):
        try:
            return service.create_import("source", {**IMPORT, "name": name})["name"]
        except service.ApiError as exc:
            assert exc.status == 409 and exc.code == "eventExists"
            return None
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(create, ["First", "Second"]))
    assert results.count(None) == 1
    assert store.get_state("w-same")["name"] in results


def test_dynamo_insert_guards_and_collision(store, monkeypatch):
    db = storage.DynamoStore.__new__(storage.DynamoStore)
    db.table, db.client = "local-test", Mock()
    storage.set_store(db)
    result = request(CREATE, IMPORT, status=201)
    args = db.client.put_item.call_args.kwargs
    assert args["ConditionExpression"] == "attribute_not_exists(pk)"
    assert args["Item"]["pk"]["S"] == "EVENT#" + result["eventId"]
    db.client.put_item.side_effect = ClientError({"Error": {"Code": "ConditionalCheckFailedException"}}, "PutItem")
    assert request(CREATE, IMPORT, status=409)["error"]["code"] == "eventExists"
    monkeypatch.setenv("SHAADIOS_LOCAL", "0")
    assert request(CREATE, IMPORT, status=403)["error"]["code"] == "localOnly"
    assert db.client.put_item.call_count == 2
    db.client.delete_item.assert_not_called()


@pytest.mark.parametrize("bad", [
    {"name": "   "}, {"name": "a" * 101}, {"confirmUnseated": "no"}, {"replace": True},
    {"eventId": "winter-wedding-demo"}, {"tablesCsv": "अ" * 100_001},
])
def test_invalid_import_payload_cannot_create_or_replace(store, bad):
    request(CREATE, {**IMPORT, **bad}, status=422)
    assert not store._items


@pytest.mark.parametrize("bad", [
    {"guestsCsv": GUESTS + "4,More,X,,no,extra\n"},
    {"guestsCsv": GUESTS.replace("label", "label,label")},
    {"guestsCsv": GUESTS + '4,"Missing quote\n'},
    {"guestsCsv": GUESTS.replace("Amal,P", "Amal,__proto__")},
    {"guestsCsv": "id,label,groupId,separateFrom\n1,Me,P,1\n"},
    {"tablesCsv": "id,capacity,wheelchairSpaces,warmth,x,y\nA,8,1,warm,1,0\nB,6,0,warm,1,0\n"},
    {"tablesCsv": "id,capacity,wheelchairSpaces,warmth,x,y\nA,8,1,warm,-1,0\n"},
])
def test_invalid_rows_both_check_and_create(store, bad):
    payload = {**IMPORT, **bad}
    preview = request(BASE + "/imports/check", payload)
    assert not preview["ok"] and preview["problemCount"] >= 1
    error = request(CREATE, payload, status=422)["error"]
    assert error["code"] == "invalidSheets" and error["details"] == preview["problems"]
    assert not store._items


def test_storage_limit_returns_actionable_error(store, monkeypatch):
    monkeypatch.setattr(storage, "MAX_ITEM_BYTES", 200)
    assert request(CREATE, IMPORT, status=422)["error"]["code"] == "tooLarge"
    assert not store._items


def test_handoff_uses_current_labels_keeps_other_steps_and_drops_cancellations(store):
    ev = request(CREATE, IMPORT, status=201)
    event_id = ev["eventId"]
    approve("/events/" + event_id, 1)
    original = service.handoff(event_id)["instructions"]
    remaining = next(i for i in original if i["labels"] == ["Meena"])
    service.apply_command(event_id, {"baseRevision": 2, "command": {
        "type": "updateGuest", "guestId": "3", "label": "Mina"}})
    service.apply_command(event_id, {"baseRevision": 3, "command": {
        "type": "cancelGroup", "groupId": "P"}})
    assert service.handoff(event_id)["instructions"] == [{**remaining, "labels": ["Mina"]}]
    service.apply_command(event_id, {"baseRevision": 4, "command": {
        "type": "updateTable", "tableId": remaining["to"], "capacity": 0, "wheelchairSpaces": 0}})
    paused = service.handoff(event_id)
    assert paused["paused"] and not paused["instructions"]
    assert "Mina" not in json.dumps(paused)


def test_conflicting_existing_groups_and_separations_get_attention_and_repair(store):
    source = "id,label,groupId,table,separateFrom\n1,Asha,P,A,3\n2,Amit,P,B,\n3,Ravi,Q,A,\n"
    ev = request(CREATE, {**IMPORT, "guestsCsv": source}, status=201)
    assert {(a["kind"], a["table"]) for a in ev["attention"]} == {
        ("separation", "A"), ("group", "A"), ("group", "B")}
    fixed = approve("/events/" + ev["eventId"], 1)
    assert not fixed["attention"] and fixed["counts"]["assigned"] == 3
