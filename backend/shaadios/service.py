"""Business operations behind the API. The browser never writes the chart directly."""

from __future__ import annotations

import uuid
from collections import Counter

from pydantic import ValidationError

from .explain import explain
from .model import (ApprovalRequest, ConfirmGroup, EventFile, EventState, LockGroup,
                    PatchRequest, ProposalRequest, SplitGroup, UnlockGroup,
                    check_event_file, check_groups_and_pairs, state_from_file)
from .moves import build_moves
from .solver import solve
from .storage import ConflictError, get_store
from .validator import check_assignment


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details=None) -> None:
        super().__init__(message)
        self.status, self.code, self.message, self.details = status, code, message, details


MESSAGES = {
    "OPTIMAL": "Fewest possible changes found.",
    "FEASIBLE": "Valid plan found. Fewer moves may be possible.",
    "INFEASIBLE": "No plan meets all current requirements.",
    "UNKNOWN": "Search ended without an answer.",
    "MODEL_INVALID": "Calculation unavailable.",
}


# ---------------------------------------------------------------- helpers


def _load(event_id: str) -> EventState:
    raw = get_store().get_state(event_id)
    if raw is None:
        raise ApiError(404, "eventNotFound", f"No event {event_id}.")
    return EventState.model_validate(raw)


def _stale(state: EventState, base: int) -> ApiError:
    return ApiError(409, "staleRevision",
                    f"This wedding is now at revision {state.revision}; your view was revision "
                    f"{base}. Refresh and calculate again.", {"currentRevision": state.revision})


def _save(state: EventState, expected: int) -> None:
    try:
        get_store().put_state(state.model_dump(), expected)
    except ConflictError as exc:
        current = _load(state.eventId)
        raise _stale(current, expected) from exc


def counts(state: EventState) -> dict:
    confirmed = state.confirmed_set()
    assigned = [g for g in state.confirmedIds if g in state.assignments]
    return {
        "confirmed": len(confirmed),
        "assigned": len(assigned),
        "waiting": len(confirmed) - len(assigned),
        "locked": sum(1 for g in state.guests if g.locked and g.id in confirmed),
        "pending": sum(1 for g in state.guests if g.id not in confirmed),
        "places": sum(t.capacity for t in state.tables),
    }


# ---------------------------------------------------------------- operations


def seed(event_file: dict, replace: bool = False) -> dict:
    try:
        ev = EventFile.model_validate(event_file)
    except ValidationError as exc:
        raise ApiError(422, "invalidEvent", "The event file has invalid fields.",
                       exc.errors(include_url=False)) from exc
    issues = check_event_file(ev)
    if issues:
        raise ApiError(422, "invalidEvent", "The event file needs correction.", issues)
    store = get_store()
    if replace:
        store.delete_event(ev.eventId)
    state = state_from_file(ev)
    try:
        store.put_state(state.model_dump(), None)
    except ConflictError as exc:
        raise ApiError(409, "eventExists", f"Event {ev.eventId} already exists.") from exc
    return view(state)


def view(state: EventState) -> dict:
    confirmed = state.confirmed_set()
    return {
        "eventId": state.eventId,
        "name": state.name,
        "revision": state.revision,
        "counts": counts(state),
        "tables": [t.model_dump() for t in state.tables],
        "guests": [{**g.model_dump(exclude={"initialTable"}),
                    "confirmed": g.id in confirmed,
                    "table": state.assignments.get(g.id)} for g in state.guests],
        "separationCount": len(state.separatePairs),
        "waitingIds": state.waiting_ids(),
        "lastApprovalId": state.lastApprovalId,
        "approvedRevision": state.approvedRevision,
        "storage": storage_label(),
        "groupNames": state.groupNames,
    }


def storage_label() -> str:
    import os
    kind = os.environ.get("SHAADIOS_STORE", "file")
    return {"dynamodb": "DynamoDB Local via AWS SAM", "memory": "in-memory test store"}.get(kind, "local JSON file")


def get_event(event_id: str) -> dict:
    return view(_load(event_id))


def apply_command(event_id: str, body: dict) -> dict:
    req = PatchRequest.model_validate(body)
    state = _load(event_id)
    if req.baseRevision != state.revision:
        raise _stale(state, req.baseRevision)
    cmd = req.command
    members = [g for g in state.guests if g.groupId == cmd.groupId]
    if not members:
        raise ApiError(404, "groupNotFound", f"No group {cmd.groupId}.")
    new = state.model_copy(deep=True)
    new_members = [g for g in new.guests if g.groupId == cmd.groupId]
    confirmed = new.confirmed_set()

    if isinstance(cmd, ConfirmGroup):
        added = [g.id for g in new_members if g.id not in confirmed]
        if not added:
            raise ApiError(422, "alreadyConfirmed", f"Group {cmd.groupId} is already confirmed.")
        new.confirmedIds += added
    elif isinstance(cmd, LockGroup):
        tables = {new.assignments.get(g.id) for g in new_members}
        if any(g.id not in confirmed for g in new_members) or None in tables:
            raise ApiError(422, "cannotLock", "Only a confirmed, seated group can be locked.",
                           [{"record": f"group {cmd.groupId}", "fix": "Approve a plan that seats them first."}])
        if len(tables) > 1:
            raise ApiError(422, "cannotLock", "Group members sit at different tables.")
        for g in new_members:
            g.locked = True
    elif isinstance(cmd, UnlockGroup):
        for g in new_members:
            g.locked = False
    elif isinstance(cmd, SplitGroup):
        if not cmd.consentConfirmed:
            raise ApiError(422, "consentRequired",
                           "Confirm that the group has agreed to sit separately before splitting.")
        flat = [i for part in cmd.parts for i in part]
        if any(not part for part in cmd.parts) or len(cmd.parts) < 2 or \
                Counter(flat) != Counter(g.id for g in new_members):
            raise ApiError(422, "badSplit", "Parts must divide every group member exactly once.")
        existing = {g.groupId for g in new.guests}
        for n, part in enumerate(cmd.parts, 1):
            gid = f"{cmd.groupId}-{n}"
            while gid in existing:
                gid += "b"
            existing.add(gid)
            for g in new_members:
                if g.id in part:
                    g.groupId = gid

    issues = check_groups_and_pairs(new.guests, new.separatePairs, new.assignments)
    if issues:
        raise ApiError(422, "contradictoryInput", "That change would contradict existing rules.", issues)
    new.revision = state.revision + 1
    _save(new, state.revision)
    return view(new)


def create_proposal(event_id: str, body: dict) -> dict:
    req = ProposalRequest.model_validate(body)
    state = _load(event_id)
    if req.baseRevision != state.revision:
        raise _stale(state, req.baseRevision)
    issues = check_groups_and_pairs(state.guests, state.separatePairs, state.assignments)
    if issues:
        raise ApiError(422, "contradictoryInput", "The current rules contradict each other.", issues)

    result = solve(state, time_limit=req.timeLimitSeconds)
    out = {"eventId": event_id, "baseRevision": state.revision, "status": result.status,
           "message": MESSAGES[result.status], "seconds": round(result.seconds, 3),
           "proposalId": None}
    if result.status == "INFEASIBLE":
        out["explanation"] = explain(state)
        return out
    if result.status == "MODEL_INVALID":
        out["diagnosticRef"] = uuid.uuid4().hex[:12]
        print(f"MODEL_INVALID ref={out['diagnosticRef']} event={event_id} note={result.note}")
        return out
    if result.status == "UNKNOWN":
        return out

    check = check_assignment(state, result.assignments)
    moves = build_moves(state, result.assignments)
    claimed_moved = sum(m["count"] for m in moves if not m["firstAssignment"])
    if not check["ok"] or claimed_moved != check["counts"]["moved"] or claimed_moved != result.moves:
        ref = uuid.uuid4().hex[:12]
        print(f"VALIDATION_FAILED ref={ref} event={event_id} violations={len(check['violations'])}")
        out.update(status="MODEL_INVALID", message=MESSAGES["MODEL_INVALID"], diagnosticRef=ref)
        return out

    proposal_id = "P-" + uuid.uuid4().hex[:10]
    proposal = {
        "proposalId": proposal_id,
        "eventId": event_id,
        "baseRevision": state.revision,
        "assignments": result.assignments,
        "moves": moves,
        "status": result.status,
        "provenMinimum": result.status == "OPTIMAL",
        "moveCount": result.moves,
        "unmetPreferences": result.unmet_preferences,
        "comfortStatus": result.comfort_status,
        "validation": {"ok": True, "counts": check["counts"]},
    }
    get_store().put_proposal(proposal)
    changed = sorted({m["to"] for m in moves} | {m["from"] for m in moves if m["from"]})
    out.update({
        "proposalId": proposal_id,
        "provenMinimum": proposal["provenMinimum"],
        "moveCount": result.moves,
        "unmetPreferences": result.unmet_preferences,
        "moves": moves,
        "changedTables": changed,
        "counts": check["counts"],
        "assignments": result.assignments,
    })
    return out


def approve(event_id: str, body: dict) -> dict:
    req = ApprovalRequest.model_validate(body)
    state = _load(event_id)
    if state.lastApprovalId == req.proposalId:
        # A retry after a lost response: never apply twice.
        return {"alreadyApplied": True, **view(state)}
    proposal = get_store().get_proposal(event_id, req.proposalId)
    if proposal is None or proposal["eventId"] != event_id:
        raise ApiError(404, "proposalNotFound", f"No proposal {req.proposalId} for this event.")
    if req.baseRevision != state.revision or proposal["baseRevision"] != state.revision:
        raise _stale(state, min(req.baseRevision, proposal["baseRevision"]))

    check = check_assignment(state, proposal["assignments"])
    if not check["ok"]:
        raise ApiError(422, "proposalInvalid", "The proposal no longer passes the seating rules.",
                       check["violations"])
    moves = build_moves(state, proposal["assignments"])
    new = state.model_copy(deep=True)
    new.assignments = dict(proposal["assignments"])
    new.revision = state.revision + 1
    new.lastApprovalId = req.proposalId
    new.approvedRevision = new.revision
    new.handoff = [{"order": m["order"], "labels": m["labels"], "from": m["from"], "to": m["to"],
                    "coordinated": m["coordinated"]} for m in moves]
    _save(new, state.revision)
    return {"alreadyApplied": False, **view(new)}


def handoff(event_id: str) -> dict:
    """Usher view: approved destinations only. No drafts, rules, needs or notes."""
    state = _load(event_id)
    return {
        "eventId": event_id,
        "approvedRevision": state.approvedRevision,
        "instructions": state.handoff if state.lastApprovalId else [],
    }
