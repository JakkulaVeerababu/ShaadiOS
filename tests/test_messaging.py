"""Use synthetic contacts and a fake HTTP transport. Never send an external message."""

import json
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import Mock
from urllib.parse import parse_qs

import pytest

from shaadios import messaging, service
from shaadios.api import lambda_handler

EV = "winter-wedding-demo"
BODY = {"baseRevision": 3, "vendor": "venue", "channel": "sms",
        "consentConfirmed": True, "sendConfirmed": True}
PHONE = "+12025550147"


@pytest.fixture
def cloud(monkeypatch, store, event_file):
    for key, value in {
        "SHAADIOS_STORE": "dynamodb", "SHAADIOS_LOCAL": "0",
        "SHAADIOS_MESSAGING": "1", "SHAADIOS_TWILIO_SECRET_ARN": "fixture-secret",
    }.items():
        monkeypatch.setenv(key, value)
    config = messaging.Settings(
        accountSid="AC" + "a" * 32, apiKeySid="SK" + "1" * 32, apiKeySecret="test-key",
        smsFrom="+12025550148", whatsappFrom="+12025550149",
        whatsappServiceSid="MG" + "2" * 32, whatsappContentSid="HX" + "3" * 32,
        recipients={EV: {"venue": {"sms": PHONE, "whatsapp": PHONE},
                         "ushers": {"sms": PHONE}}},
    )
    monkeypatch.setattr(messaging, "_settings", lambda: config)
    conn = Mock()
    conn.getresponse.return_value.status = 201
    conn.getresponse.return_value.read.return_value = b'{"sid":"SM123","status":"queued"}'
    monkeypatch.setattr(messaging.http.client, "HTTPSConnection", lambda *a, **kw: conn)
    service.seed(event_file)
    return conn


@pytest.fixture
def approved(cloud):
    service.apply_command(EV, {
        "baseRevision": 1, "command": {"type": "confirmGroup", "groupId": "LATE"},
    })
    candidate = service.create_proposal(EV, {"baseRevision": 2})
    saved = service.approve(EV, {"baseRevision": 2, "proposalId": candidate["proposalId"]})
    assert saved["approvedRevision"] == saved["revision"] == 3
    return cloud


def test_local_demo_cannot_send_even_when_provider_variables_are_set(cloud, monkeypatch):
    monkeypatch.setenv("SHAADIOS_LOCAL", "1")
    result = lambda_handler({"httpMethod": "POST", "path": f"/events/{EV}/messages",
                             "body": json.dumps(BODY)})
    assert result["statusCode"] == 403
    assert json.loads(result["body"])["error"]["code"] == "messagingDisabled"
    assert service.get_event(EV)["messagingEnabled"] is False
    cloud.request.assert_not_called()


@pytest.mark.parametrize("override", [
    {"consentConfirmed": False}, {"sendConfirmed": False}, {"consentConfirmed": "true"},
    {"baseRevision": 2}, {"vendor": "catering"}, {"vendor": "ushers", "channel": "whatsapp"},
    {"recipient": PHONE}, {"body": "arbitrary message"}, {"channel": "email"},
])
def test_rejects_unapproved_request_and_arbitrary_input(approved, override):
    with pytest.raises(service.ApiError) as err:
        service.dispatch_message(EV, {**BODY, **override})
    assert err.value.status in {403, 409, 422}
    approved.request.assert_not_called()


def test_rejects_chart_before_approval_and_after_edits(cloud):
    with pytest.raises(service.ApiError, match="Approve"):
        service.dispatch_message(EV, {**BODY, "baseRevision": 1})
    p = service.create_proposal(EV, {"baseRevision": 1})
    service.approve(EV, {"baseRevision": 1, "proposalId": p["proposalId"]})
    service.apply_command(EV, {"baseRevision": 2, "command": {
        "type": "updateTable", "tableId": "T01", "warmth": "sheltered",
    }})
    with pytest.raises(service.ApiError, match="Approve"):
        service.dispatch_message(EV, BODY)
    cloud.request.assert_not_called()


def test_controlled_provider_failure_never_echoes_secret_or_endpoint(approved, monkeypatch):
    def bad_config():
        raise RuntimeError(PHONE)

    monkeypatch.setattr(messaging, "_settings", bad_config)
    with pytest.raises(service.ApiError) as exc:
        service.dispatch_message(EV, BODY)
    assert exc.value.status == 503 and PHONE not in str(exc.value)
    approved.request.assert_not_called()


def test_sms_keeps_names_and_needs_private_and_deduplicates_concurrent_attempts(approved, store):
    with ThreadPoolExecutor(max_workers=4) as pool:
        attempts = list(pool.map(lambda _: service.dispatch_message(EV, BODY), range(4)))
    assert [r for r in attempts if not r["duplicate"]] == [{"status": "accepted", "duplicate": False}]
    assert service.dispatch_message(EV, BODY) == {"status": "accepted", "duplicate": True}
    approved.request.assert_called_once()
    request = approved.request.call_args
    assert request.args[0] == "POST" and request.args[1].endswith("/Messages.json")
    assert request.kwargs["headers"]["Authorization"].startswith("Basic ")
    fields = parse_qs(request.kwargs["body"])
    assert fields["To"] == [PHONE]
    assert fields["Body"] == [
        "ShaadiOS | Revision 3 approved. 400 guests seated. Please confirm the hall is ready. Reply STOP to opt out."
    ]
    assert PHONE not in repr(store._items)
    assert service.get_event(EV)["revision"] == 3


def test_whatsapp_uses_approved_template_and_fixed_variables(approved):
    result = service.dispatch_message(EV, {**BODY, "channel": "whatsapp"})
    assert result["status"] == "accepted"
    fields = parse_qs(approved.request.call_args.kwargs["body"])
    assert "Body" not in fields and fields["To"] == ["whatsapp:" + PHONE]
    assert fields["From"] == ["whatsapp:+12025550149"]
    assert fields["ContentSid"] == ["HX" + "3" * 32]
    assert fields["MessagingServiceSid"] == ["MG" + "2" * 32]
    assert json.loads(fields["ContentVariables"][0]) == {
        "1": "3", "2": "400", "3": "Please confirm the hall is ready.",
    }


@pytest.mark.parametrize(("code", "expected"), [(401, "rejected"), (502, "unknown"), (None, "unknown")])
def test_uncertain_or_failed_send_is_never_repeated(approved, code, expected):
    if code is None:
        approved.getresponse.side_effect = TimeoutError()
    else:
        approved.getresponse.return_value.status = code
    assert service.dispatch_message(EV, BODY) == {"status": expected, "duplicate": False}
    assert service.dispatch_message(EV, BODY) == {"status": expected, "duplicate": True}
    approved.request.assert_called_once()


def test_concurrent_edit_during_secret_read_cancels_send(approved, monkeypatch):
    config = messaging._settings()

    def concurrent_edit():
        service.apply_command(EV, {"baseRevision": 3, "command": {
            "type": "updateTable", "tableId": "T01", "warmth": "sheltered",
        }})
        return config

    monkeypatch.setattr(messaging, "_settings", concurrent_edit)
    with pytest.raises(service.ApiError) as exc:
        service.dispatch_message(EV, BODY)
    assert exc.value.status == 409
    approved.request.assert_not_called()
