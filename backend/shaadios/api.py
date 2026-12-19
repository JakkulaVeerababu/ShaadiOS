"""AWS Lambda handler (API Gateway proxy format) for every /events route.

Logs contain only request ID, route, status and revision: never names or needs.
"""

from __future__ import annotations

import json
import os
import re
import uuid

from pydantic import ValidationError

from . import access, service
from .service import ApiError
from .storage import ItemTooLarge


def _route(method, suffix, handler, roles):
    pattern = re.compile(r"^/events/(?P<eventId>[A-Za-z0-9_-]{1,64})" + re.escape(suffix) + r"/?$")
    return method, pattern, f"{method} /events/{{id}}{suffix}", handler, roles


# The access endpoint returns the role itself and never fetches guest records.
ROUTES = [
    _route("GET", "/access", None, access.MEMBERS),
    _route("GET", "", service.get_event, access.PLANNERS),
    _route("GET", "/handoff", service.handoff, access.MEMBERS),
    _route("POST", "/handoff", service.update_handoff, access.ORGANIZERS | {"usher"}),
    _route("PATCH", "", service.apply_command, access.ORGANIZERS),
    _route("POST", "/proposals", service.create_proposal, access.ORGANIZERS),
    _route("POST", "/approvals", service.approve, access.ORGANIZERS),
    _route("POST", "/imports/check", service.check_import, access.ORGANIZERS),
    _route("POST", "/imports/create", service.create_import, access.ORGANIZERS),
    _route("POST", "/messages", service.dispatch_message, access.ORGANIZERS),
]


def _headers() -> dict:
    origin = os.environ.get("SHAADIOS_CORS_ORIGIN") or ("*" if access.local_demo() else None)
    return {
        "Content-Type": "application/json",
        **({"Access-Control-Allow-Origin": origin} if origin else {}),
        "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type,Authorization",
        "Cache-Control": "no-store",
    }


def _respond(status: int, body: dict, request_id: str) -> dict:
    return {"statusCode": status, "headers": {**_headers(), "X-Request-Id": request_id},
            "body": json.dumps(body)}


def lambda_handler(event: dict, context=None) -> dict:
    request_id = getattr(context, "aws_request_id", None) or uuid.uuid4().hex[:12]
    method = (event.get("httpMethod") or event.get("requestContext", {}).get("http", {}).get("method", "GET")).upper()
    path = event.get("path") or event.get("rawPath") or "/"
    stage = event.get("requestContext", {}).get("stage")
    if stage and path.startswith(f"/{stage}/"):
        path = path[len(stage) + 1:]
    if method == "OPTIONS":
        return {"statusCode": 204, "headers": _headers(), "body": ""}

    route_name, status, revision = "unknown", 500, None
    try:
        for m, pattern, name, fn, allowed in ROUTES:
            match = pattern.match(path)
            if match and m == method:
                route_name = name
                event_id = match.group("eventId")
                if fn is service.create_import and not access.local_demo():
                    raise ApiError(403, "localOnly", "Creating a wedding from sheets is available locally only.")
                role = access.require_role(event, event_id, allowed)
                args = [event_id]
                if method in ("PATCH", "POST"):
                    try:
                        body = json.loads(event.get("body") or "{}")
                    except json.JSONDecodeError as exc:
                        raise ApiError(400, "unreadableJson", "The request body is not valid JSON.") from exc
                    if not isinstance(body, dict):
                        raise ApiError(400, "unreadableJson", "The request body must be a JSON object.")
                    args.append(body)
                result = fn(*args) if fn else {"eventId": event_id, "role": role}
                status = 201 if fn is service.create_import else 200
                revision = result.get("revision", result.get("baseRevision", result.get("approvedRevision")))
                return _respond(status, result, request_id)
        status = 404
        return _respond(404, {"error": {"code": "routeNotFound", "message": "Unknown route."}}, request_id)
    except ItemTooLarge:
        status = 422
        return _respond(status, {"error": {"code": "tooLarge", "message":
            "This wedding exceeds the storage limit. Use fewer rows or shorter labels."}}, request_id)
    except ValidationError as exc:
        status = 422
        return _respond(422, {"error": {"code": "invalidFields", "message": "Some fields are invalid.",
                                        "details": exc.errors(include_url=False, include_input=False)}},
                        request_id)
    except ApiError as exc:
        status = exc.status
        if exc.details and isinstance(exc.details, dict):
            revision = exc.details.get("currentRevision")
        return _respond(exc.status, {"error": {"code": exc.code, "message": exc.message,
                                               "details": exc.details}}, request_id)
    except Exception as exc:  # noqa: BLE001
        status = 500
        print(f"ERROR request={request_id} type={type(exc).__name__}")
        return _respond(500, {"error": {"code": "internal", "message": "Calculation unavailable.",
                                        "diagnosticRef": request_id}}, request_id)
    finally:
        print(json.dumps({"requestId": request_id, "route": route_name, "status": status,
                          "revision": revision}), flush=True)
