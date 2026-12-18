"""One-way vendor briefings. No contact details or guest names enter the dispatch log."""

from __future__ import annotations

import base64
import http.client
import json
import os
from typing import Literal
from urllib.parse import urlencode

from pydantic import Field, StrictBool, StrictInt, ValidationError

from .model import Strict
from .storage import ConflictError, get_store

ACTIONS = {
    "catering": "Please confirm the meal count.",
    "venue": "Please confirm the hall is ready.",
    "ushers": "Please review the latest usher sheet.",
}
PHONE = r"^\+[1-9][0-9]{7,14}$"


class DispatchRequest(Strict):
    baseRevision: StrictInt = Field(ge=1)
    vendor: Literal["catering", "venue", "ushers"]
    channel: Literal["sms", "whatsapp"]
    consentConfirmed: StrictBool
    sendConfirmed: StrictBool


class Contact(Strict):
    sms: str | None = Field(default=None, pattern=PHONE)
    whatsapp: str | None = Field(default=None, pattern=PHONE)


class Settings(Strict):
    accountSid: str = Field(pattern=r"^AC[a-fA-F0-9]{32}$")
    apiKeySid: str = Field(pattern=r"^SK[a-fA-F0-9]{32}$")
    apiKeySecret: str = Field(min_length=1, repr=False)
    smsFrom: str | None = Field(default=None, pattern=PHONE)
    whatsappFrom: str | None = Field(default=None, pattern=PHONE)
    whatsappServiceSid: str | None = Field(default=None, pattern=r"^MG[a-fA-F0-9]{32}$")
    whatsappContentSid: str | None = Field(default=None, pattern=r"^HX[a-fA-F0-9]{32}$")
    recipients: dict[str, dict[str, Contact]] = Field(repr=False)


def enabled() -> bool:
    # Local APIs have no identity provider. Never enable paid sends on those routes.
    return bool(os.environ.get("SHAADIOS_LOCAL") == "0"
                and os.environ.get("SHAADIOS_STORE") == "dynamodb"
                and os.environ.get("SHAADIOS_MESSAGING") == "1"
                and os.environ.get("SHAADIOS_TWILIO_SECRET_ARN"))


def _settings() -> Settings:
    import boto3

    secret = boto3.client("secretsmanager").get_secret_value(
        SecretId=os.environ["SHAADIOS_TWILIO_SECRET_ARN"]
    )["SecretString"]
    return Settings.model_validate_json(secret)


def _twilio(settings: Settings, payload: dict) -> str:
    """No redirects or retries. Even a successful create does not confirm delivery."""
    credentials = f"{settings.apiKeySid}:{settings.apiKeySecret}".encode()
    auth = base64.b64encode(credentials).decode("ascii")
    conn = http.client.HTTPSConnection("api.twilio.com", timeout=6)
    try:
        conn.request("POST", f"/2010-04-01/Accounts/{settings.accountSid}/Messages.json",
                     body=urlencode(payload), headers={
                         "Authorization": "Basic " + auth,
                         "Content-Type": "application/x-www-form-urlencoded",
                     })
        response = conn.getresponse()
        if 400 <= response.status < 500:
            return "rejected"
        if response.status != 201:
            return "unknown"
        data = json.loads(response.read(64 * 1024))
        if not isinstance(data, dict) or not data.get("sid"):
            return "unknown"
        return "rejected" if data.get("status") in {"failed", "undelivered", "canceled"} else "accepted"
    finally:
        conn.close()


def dispatch(event_id: str, body: dict) -> dict:
    from .service import ApiError, _load, _stale, attention

    if not enabled():
        raise ApiError(403, "messagingDisabled", "Provider messaging is disabled. Use a manual draft.")
    try:
        req = DispatchRequest.model_validate(body)
    except ValidationError:
        raise ApiError(422, "invalidDispatch", "Choose a recipient, channel and current revision.") from None
    if not req.consentConfirmed or not req.sendConfirmed:
        raise ApiError(422, "consentRequired", "Confirm recipient consent and approve this message first.")

    state = _load(event_id)
    if req.baseRevision != state.revision:
        raise _stale(state, req.baseRevision)
    if (not state.lastApprovalId or state.approvedRevision != state.revision
            or state.waiting_ids() or not state.assignments or attention(state)):
        raise ApiError(409, "approvalRequired", "Approve the current seating chart before sending updates.")

    try:
        config = _settings()
    except Exception:  # Never echo secret validation or provider errors into the API response.
        raise ApiError(503, "messagingUnavailable", "The provider settings could not be verified.") from None

    contact = config.recipients.get(event_id, {}).get(req.vendor)
    recipient = getattr(contact, req.channel, None)
    if not recipient:
        raise ApiError(403, "recipientUnavailable", "This vendor has no approved contact for this channel.")

    action = ACTIONS[req.vendor]
    revision, count = str(state.revision), str(len(state.assignments))
    if req.channel == "sms":
        if not config.smsFrom:
            raise ApiError(503, "channelUnavailable", "Configure the SMS sender first.")
        payload = {
            "To": recipient, "From": config.smsFrom,
            "Body": f"ShaadiOS | Revision {revision} approved. {count} guests seated. {action} Reply STOP to opt out.",
        }
    else:
        if not (config.whatsappFrom and config.whatsappServiceSid and config.whatsappContentSid):
            raise ApiError(503, "channelUnavailable", "Configure an approved WhatsApp template and sender first.")
        payload = {
            "To": "whatsapp:" + recipient, "From": "whatsapp:" + config.whatsappFrom,
            "MessagingServiceSid": config.whatsappServiceSid, "ContentSid": config.whatsappContentSid,
            "ContentVariables": json.dumps({"1": revision, "2": count, "3": action}),
        }

    store = get_store()
    key = f"{revision}#{req.vendor}#{req.channel}"
    try:
        existing = store.reserve_message(event_id, key, state.revision)
    except ConflictError:
        raise ApiError(409, "reservationFailed", "Refresh the chart and check the latest revision.") from None
    if existing:
        return {"status": existing, "duplicate": True}
    try:
        outcome = _twilio(config, payload)
    except (OSError, http.client.HTTPException, ValueError):
        # The provider might have accepted the request before the connection failed.
        outcome = "unknown"
    store.finish_message(event_id, key, outcome)
    return {"status": outcome, "duplicate": False}
