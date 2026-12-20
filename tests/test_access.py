"""Gateway context, wedding isolation and access administration. No network calls."""

import json
import sys
import time
from pathlib import Path
from unittest.mock import Mock

import pytest

from shaadios import access, service
from shaadios.api import lambda_handler

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from event_access import manage  # noqa: E402

EV = "winter-wedding-demo"
WHO = "c224c5ce-02bb-41ea-b6f4-335767ae0dff"
CLAIMS = {"iss": "https://issuer.example/pool", "aud": "webclient", "sub": WHO,
          "token_use": "id", "exp": str(int(time.time()) + 3600)}


def request(method="GET", path="", claims=CLAIMS, body=None, event_id=EV):
    result = lambda_handler({
        "httpMethod": method, "path": f"/demo/events/{event_id}{path}",
        "requestContext": {"stage": "demo", "authorizer": {"claims": claims}},
        "body": body,
        "headers": {"Authorization": "client-header", "x-role": "organizer", "x-sub": WHO},
    })
    return result["statusCode"], json.loads(result["body"] or "{}")


@pytest.fixture
def cloud(monkeypatch, store, event_file):
    service.seed(event_file)
    monkeypatch.setenv("SHAADIOS_LOCAL", "0")
    monkeypatch.setenv("SHAADIOS_COGNITO_ISSUER", CLAIMS["iss"])
    monkeypatch.setenv("SHAADIOS_COGNITO_CLIENT_ID", CLAIMS["aud"])
    monkeypatch.setenv("SHAADIOS_ACCESS_TABLE", "roles")
    db = Mock()
    db.get_item.return_value = {}
    monkeypatch.setattr(access, "_client", lambda: db)
    return db


def role(db, name):
    db.get_item.return_value = {"Item": {"role": {"S": name}}}


def test_cloud_without_credentials_fails_closed(cloud, monkeypatch):
    for claims in (None, {}, {**CLAIMS, "iss": "other"}, {**CLAIMS, "aud": "other"},
                   {**CLAIMS, "sub": ""}, {**CLAIMS, "exp": "1"}, {**CLAIMS, "token_use": "access"}):
        assert request(claims=claims)[0] == 401
    monkeypatch.delenv("SHAADIOS_COGNITO_CLIENT_ID")
    assert request()[0] == 401
    cloud.get_item.assert_not_called()


def test_gateway_expiry_formats_and_invalid_dates(cloud, monkeypatch):
    role(cloud, "organizer")
    monkeypatch.setattr(time, "time", lambda: 1666692718)
    for exp in ("Tue Oct 25 10:11:59 UTC 2022", "1666692719", 1666692719):
        assert request(path="/access", claims={**CLAIMS, "exp": exp})[0] == 200
    cloud.reset_mock()
    for exp in ("Tue Oct 25 10:11:58 UTC 2022", "Tue Oct 25 10:11:57 UTC 2022",
                "Tue Oct 25 10:11:59 PST 2022", "garbage", None, 1666692719.5):
        assert request(path="/access", claims={**CLAIMS, "exp": exp})[0] == 401
    cloud.get_item.assert_not_called()


def test_lambda_absent_mode_never_defaults_to_public(cloud, monkeypatch):
    monkeypatch.delenv("SHAADIOS_LOCAL")
    monkeypatch.setenv("AWS_LAMBDA_FUNCTION_NAME", "deployed")
    monkeypatch.delenv("AWS_SAM_LOCAL", raising=False)
    assert request(claims=None)[0] == 401
    monkeypatch.setenv("AWS_SAM_LOCAL", "true")
    assert request(path="/access", claims=None) == (200, {"eventId": EV, "role": "organizer"})


def test_access_checked_per_wedding_and_revoked_immediately(cloud):
    role(cloud, "organizer")
    assert request(path="/access") == (200, {"eventId": EV, "role": "organizer"})
    cloud.get_item.assert_called_once_with(TableName="roles", ConsistentRead=True,
                                           Key={"eventId": {"S": EV}, "subject": {"S": WHO}})
    cloud.get_item.return_value = {}
    assert request(event_id="other")[0] == 403
    assert cloud.get_item.call_args.kwargs["Key"]["eventId"] == {"S": "other"}
    assert request()[0] == 403
    role(cloud, "admin")
    assert request()[0] == 403
    cloud.get_item.side_effect = RuntimeError("private table error")
    status, body = request()
    assert status == 503 and "private table error" not in str(body)


@pytest.mark.parametrize("name", ["viewer", "usher"])
def test_read_roles_cannot_write_or_send(cloud, name):
    role(cloud, name)
    assert request(path="/access")[1]["role"] == name
    assert request()[0] == (200 if name == "viewer" else 403)
    code, handoff = request(path="/handoff")
    assert code == 200 and "guests" not in handoff
    for path in ("", "/proposals", "/approvals", "/imports/check", "/imports/create", "/messages"):
        # A malformed body should still be rejected at the access boundary.
        assert request("POST" if path else "PATCH", path, body="bad json")[0] == 403
    assert service.get_event(EV)["revision"] == 1


def test_only_usher_and_organizer_can_update_approved_steps(cloud):
    role(cloud, "viewer")
    assert request("POST", "/handoff", body="{}")[0] == 403
    role(cloud, "organizer")
    request("PATCH", body=json.dumps({"baseRevision": 1, "command": {"type": "confirmGroup", "groupId": "LATE"}}))
    p = request("POST", "/proposals", body=json.dumps({"baseRevision": 2}))[1]
    request("POST", "/approvals", body=json.dumps({"baseRevision": 2, "proposalId": p["proposalId"]}))
    role(cloud, "usher")
    code, sheet = request("POST", "/handoff", body=json.dumps({
        "baseRevision": 3, "progressVersion": 0, "order": 1, "status": "done"}))
    assert code == 200 and sheet["instructions"][0]["status"] == "done"
    assert "guests" not in sheet and "assignments" not in sheet
    assert request("POST", "/handoff", body=json.dumps({
        "baseRevision": 3, "progressVersion": 1, "order": 2, "status": "done", "to": "T03"}))[0] == 422


def test_organizer_can_edit_but_cannot_grant_or_create_another_wedding(cloud):
    role(cloud, "organizer")
    data = json.dumps({"baseRevision": 1, "command": {"type": "confirmGroup", "groupId": "LATE"}})
    assert request("PATCH", body=data)[1]["revision"] == 2
    assert request("POST", "/access", body='{}')[0] == 404
    assert request("POST", "/imports/create", body='{}')[0] == 403
    assert request("POST", "/messages", body='bad json')[0] == 400


def test_cors_preflight_and_private_logs(cloud, monkeypatch, capsys):
    monkeypatch.setenv("SHAADIOS_CORS_ORIGIN", "https://app.example")
    preflight = lambda_handler({"httpMethod": "OPTIONS", "path": "/events/" + EV})
    assert preflight["statusCode"] == 204
    assert preflight["headers"]["Access-Control-Allow-Origin"] == "https://app.example"
    assert "Authorization" in preflight["headers"]["Access-Control-Allow-Headers"]
    request(claims=None)
    request(path="/access")
    logs = capsys.readouterr().out
    assert WHO not in logs and EV not in logs and "client-header" not in logs


def test_cli_admin_grant_inspect_and_revocation_only():
    session = Mock()
    api = session.client.return_value
    api.describe_stacks.return_value = {"Stacks": [{"Outputs": [
        {"OutputKey": name, "OutputValue": value}
        for name, value in (("UserPoolId", "pool"), ("AccessTableName", "roles"), ("TableName", "events"))
    ]}]}
    api.admin_get_user.return_value = {"Enabled": True, "UserAttributes": [{"Name": "sub", "Value": WHO}]}
    args = (session, "stack", EV, WHO)
    assert manage(*args, "usher", False) == "Membership set to usher."
    check, write = api.transact_write_items.call_args.kwargs["TransactItems"]
    assert check["ConditionCheck"]["Key"]["pk"]["S"] == "EVENT#" + EV
    item = write["Put"]["Item"]
    assert item == {"eventId": {"S": EV}, "subject": {"S": WHO}, "role": {"S": "usher"}}
    api.get_item.return_value = {"Item": item}
    assert manage(*args, None, False) == "usher"
    api.admin_get_user.return_value["Enabled"] = False
    with pytest.raises(ValueError):
        manage(*args, "organizer", False)
    api.transact_write_items.assert_called_once()
    assert manage(*args, None, True) == "Membership revoked."
    api.delete_item.assert_called_once_with(TableName="roles", Key={"eventId": {"S": EV}, "subject": {"S": WHO}})
