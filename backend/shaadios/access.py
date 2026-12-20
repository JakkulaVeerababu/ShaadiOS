"""Per-wedding access for the Cognito-authorized API Gateway REST integration.

Gateway authenticates the ID token and sets requestContext.authorizer.claims.
Never accept identities from client headers, query strings or request bodies.
The Lambda role can read the membership table but cannot write to it.
"""

from __future__ import annotations

import os
import time
from datetime import datetime, timezone
from functools import lru_cache

from .service import ApiError

ORGANIZERS = frozenset({"organizer"})
PLANNERS = ORGANIZERS | {"viewer"}
MEMBERS = PLANNERS | {"usher"}


def local_demo() -> bool:
    """Only bypass login for the development server and the SAM emulator."""
    in_lambda = bool(os.environ.get("AWS_LAMBDA_FUNCTION_NAME"))
    sam = os.environ.get("AWS_SAM_LOCAL") == "true"
    return os.environ.get("SHAADIOS_LOCAL", "1") == "1" and (not in_lambda or sam)


def _expiry(value: object) -> int:
    """REST API Gateway can render Cognito's numeric exp as a UTC date."""
    if type(value) is int:
        return value
    if isinstance(value, str):
        if value.isascii() and value.isdecimal():
            return int(value)
        parsed = datetime.strptime(value, "%a %b %d %H:%M:%S UTC %Y")
        return int(parsed.replace(tzinfo=timezone.utc).timestamp())
    raise ValueError("Invalid expiry")


def _subject(event: dict) -> str:
    issuer = os.environ.get("SHAADIOS_COGNITO_ISSUER")
    client = os.environ.get("SHAADIOS_COGNITO_CLIENT_ID")
    try:
        claims = event["requestContext"]["authorizer"]["claims"]
        subject = claims["sub"]
        if (issuer and client and claims["iss"] == issuer and claims["aud"] == client
                and claims["token_use"] == "id" and _expiry(claims["exp"]) > time.time()
                and isinstance(subject, str) and 0 < len(subject) <= 128):
            return subject
    except (KeyError, TypeError, ValueError, OverflowError):
        pass
    raise ApiError(401, "signInRequired", "Sign in again to open this wedding.")


@lru_cache(maxsize=1)
def _client():
    import boto3
    return boto3.client("dynamodb")


def require_role(event: dict, event_id: str, allowed: frozenset[str]) -> str:
    if local_demo():
        return "organizer"
    subject = _subject(event)
    table = os.environ.get("SHAADIOS_ACCESS_TABLE")
    if not table:
        raise ApiError(503, "accessUnavailable", "Unable to check access. Please try again later.")
    try:
        # Do not cache permissions. Revocations must be effective on the next request.
        response = _client().get_item(
            TableName=table,
            Key={"eventId": {"S": event_id}, "subject": {"S": subject}},
            ConsistentRead=True,
        )
        role = response.get("Item", {}).get("role", {}).get("S")
    except Exception as exc:
        raise ApiError(503, "accessUnavailable", "Unable to check access. Please try again later.") from exc
    if not isinstance(role, str) or role not in allowed:
        raise ApiError(403, "accessDenied", "You do not have permission for this action at this wedding.")
    return role
