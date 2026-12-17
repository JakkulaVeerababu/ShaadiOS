"""Business operations behind the API. The browser never writes the chart directly."""

from __future__ import annotations

import uuid
from collections import Counter
from datetime import datetime, timezone

from pydantic import ValidationError

from .explain import explain
from .model import (AddGuest, AddSeparation, Guest, RemoveSeparation, UpdateGuest,
                    ApprovalRequest, CancelGroup, ConfirmGroup, UpdateTable, EventFile, EventState, LockGroup,
                    PatchRequest, ProposalRequest, SplitGroup, UnlockGroup,
                    check_event_file, check_groups_and_pairs, state_from_file)
from .moves import build_moves, group_name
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


HISTORY_LIMIT = 40


def _log(state: EventState, kind: str, text: str, **extra) -> None:
    """Append a short, privacy-safe entry: what changed, never why or anyone's needs."""
    entry = {"revision": state.revision, "kind": kind, "text": text,
             "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), **extra}
    state.history = (state.history + [entry])[-HISTORY_LIMIT:]


def _people(n: int) -> str:
    return f"{n} {'person' if n == 1 else 'people'}"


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
    _log(state, "seed", f"Wedding loaded: {len(state.confirmedIds)} confirmed guests at {len(state.tables)} tables.")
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
        "separatePairs": state.separatePairs,
        "waitingIds": state.waiting_ids(),
        "lastApprovalId": state.lastApprovalId,
        "approvedRevision": state.approvedRevision,
        "storage": storage_label(),
        "groupNames": state.groupNames,
        "attention": attention(state),
        "history": list(reversed(state.history)),
    }


def storage_label() -> str:
    import os
    kind = os.environ.get("SHAADIOS_STORE", "file")
    if kind == "dynamodb" and os.environ.get("SHAADIOS_LOCAL", "1") == "0":
        return "Amazon DynamoDB on AWS Lambda"
    return {"dynamodb": "DynamoDB Local via AWS SAM", "memory": "in-memory test store"}.get(kind, "local JSON file")


def get_event(event_id: str) -> dict:
    return view(_load(event_id))


def apply_command(event_id: str, body: dict) -> dict:
    req = PatchRequest.model_validate(body)
    state = _load(event_id)
    if req.baseRevision != state.revision:
        raise _stale(state, req.baseRevision)
    cmd = req.command
    new = state.model_copy(deep=True)
    if isinstance(cmd, UpdateTable):
        _update_table(new, cmd)
        new.revision = state.revision + 1
        t = new.table_map()[cmd.tableId]
        bits = [f"warmth {t.warmth}" if cmd.warmth else None,
                f"{t.capacity} usable places" if cmd.capacity is not None else None,
                f"{t.wheelchairSpaces} wheelchair places" if cmd.wheelchairSpaces is not None else None]
        _log(new, "venue", f"Venue change at {t.id}: {', '.join(b for b in bits if b)}.", table=t.id)
        _save(new, state.revision)
        return view(new)

    if isinstance(cmd, (UpdateGuest, AddGuest, AddSeparation, RemoveSeparation)):
        new.revision = state.revision + 1
        _guest_command(new, cmd)
        issues = check_groups_and_pairs(new.guests, new.separatePairs, new.assignments)
        if issues:
            raise ApiError(422, "contradictoryInput", "That change would contradict existing rules.", issues)
        new.revision = state.revision + 1
        _save(new, state.revision)
        return view(new)

    members = [g for g in state.guests if g.groupId == cmd.groupId]
    if not members:
        raise ApiError(404, "groupNotFound", f"No group {cmd.groupId}.")
    new_members = [g for g in new.guests if g.groupId == cmd.groupId]
    confirmed = new.confirmed_set()

    if isinstance(cmd, CancelGroup):
        ids = {g.id for g in new_members}
        if not ids & confirmed:
            raise ApiError(422, "notConfirmed", f"{group_name(cmd.groupId, new.groupNames)} is not confirmed.")
        new.confirmedIds = [i for i in new.confirmedIds if i not in ids]
        for i in ids:
            new.assignments.pop(i, None)
        for g in new_members:
            g.locked = False
    elif isinstance(cmd, ConfirmGroup):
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
    name = group_name(cmd.groupId, new.groupNames)
    n = len(members)
    if isinstance(cmd, CancelGroup):
        _log(new, "cancel", f"Cancelled {name} ({_people(n)}); their places are free.")
    elif isinstance(cmd, ConfirmGroup):
        _log(new, "confirm", f"Confirmed {name} ({_people(n)}); waiting for a table.")
    elif isinstance(cmd, LockGroup):
        _log(new, "lock", f"Locked {name} at {new.assignments.get(new_members[0].id)}.")
    elif isinstance(cmd, UnlockGroup):
        _log(new, "unlock", f"Released the promise to {name}.")
    elif isinstance(cmd, SplitGroup):
        sizes = " + ".join(str(len(p)) for p in cmd.parts)
        _log(new, "split", f"Split {name} into {sizes}, with their consent.")
    _save(new, state.revision)
    return view(new)


def _guest_command(state: EventState, cmd) -> None:
    guests = state.guest_map()
    if isinstance(cmd, UpdateGuest):
        g = guests.get(cmd.guestId)
        if g is None:
            raise ApiError(404, "guestNotFound", f"No guest {cmd.guestId}.")
        changes = {k: v for k, v in cmd.model_dump(exclude={"type", "guestId"}).items()
                   if v is not None and getattr(g, k) != v}
        if not changes:
            raise ApiError(422, "noChange", "Nothing changed for this guest.")
        for k, v in changes.items():
            setattr(g, k, v)
        if g.needsWarmth:
            g.prefersWarmth = False
        what = "name" if set(changes) == {"label"} else "seating needs"
        _log(state, "guest", f"Updated {what} for a guest in {group_name(g.groupId, state.groupNames)}.")
        return
    if isinstance(cmd, AddGuest):
        if bool(cmd.groupId) == bool(cmd.newGroupName):
            raise ApiError(422, "invalidFields", "Choose an existing party or name a new one.")
        if cmd.groupId and cmd.groupId not in {g.groupId for g in state.guests}:
            raise ApiError(404, "groupNotFound", f"No group {cmd.groupId}.")
        n = len(state.guests) + 1
        while f"G{n:03d}" in guests:
            n += 1
        gid = f"G{n:03d}"
        group = cmd.groupId
        if group is None:
            base = "".join(ch for ch in cmd.newGroupName.upper() if ch.isalnum())[:20] or "PARTY"
            group, k = base, 2
            existing = {g.groupId for g in state.guests}
            while group in existing:
                group, k = f"{base}{k}", k + 1
            state.groupNames[group] = cmd.newGroupName.strip()
        state.guests.append(Guest(id=gid, label=cmd.label.strip(), groupId=group,
                                  needsWarmth=cmd.needsWarmth, needsWheelchair=cmd.needsWheelchair,
                                  prefersWarmth=cmd.prefersWarmth and not cmd.needsWarmth))
        state.confirmedIds.append(gid)
        _log(state, "addGuest", f"Added a guest to {group_name(group, state.groupNames)}; waiting for a table.")
        return
    a, b = cmd.guestIds
    if a not in guests or b not in guests:
        raise ApiError(404, "guestNotFound", "Both guests must be on the guest list.")
    key = sorted([a, b])
    present = [p for p in state.separatePairs if sorted(p) == key]
    if isinstance(cmd, AddSeparation):
        if a == b:
            raise ApiError(422, "invalidFields", "Choose two different guests.")
        if present:
            raise ApiError(422, "noChange", "These two guests already sit apart.")
        state.separatePairs.append([a, b])
        _log(state, "separation", "Added a rule that two guests sit at different tables.")
    else:
        if not present:
            raise ApiError(422, "noChange", "There is no such rule.")
        state.separatePairs = [p for p in state.separatePairs if sorted(p) != key]
        _log(state, "separation", "Removed a sit-apart rule.")


def _update_table(state: EventState, cmd: UpdateTable) -> None:
    table = state.table_map().get(cmd.tableId)
    if table is None:
        raise ApiError(404, "tableNotFound", f"No table {cmd.tableId}.")
    if cmd.warmth is None and cmd.capacity is None and cmd.wheelchairSpaces is None:
        raise ApiError(422, "noChange", "Say what changed: warmth, capacity or wheelchair places.")
    for t in state.tables:
        if t.id == cmd.tableId:
            if cmd.warmth is not None:
                t.warmth = cmd.warmth
            if cmd.capacity is not None:
                t.capacity = cmd.capacity
            if cmd.wheelchairSpaces is not None:
                t.wheelchairSpaces = cmd.wheelchairSpaces
            if t.wheelchairSpaces > t.capacity:
                raise ApiError(422, "invalidTable", "Wheelchair places cannot exceed the table's places.",
                               [{"record": f"table {t.id}", "fix": "Lower the wheelchair places."}])


def attention(state: EventState) -> list[dict]:
    """Guests whose approved seat no longer meets a hard rule, e.g. after a heater fails."""
    guests = state.guest_map()
    tables = state.table_map()
    out: list[dict] = []
    seated_by_table: dict[str, list[str]] = {}
    for gid, tid in state.assignments.items():
        seated_by_table.setdefault(tid, []).append(gid)
    for tid, ids in seated_by_table.items():
        t = tables.get(tid)
        if t is None:
            continue
        warm_fail = [i for i in ids if guests[i].needsWarmth and t.warmth != "warm"]
        if warm_fail:
            out.append({"table": tid, "kind": "warmth", "guestIds": warm_fail,
                        "locked": any(guests[i].locked for i in warm_fail),
                        "message": f"{tid} is no longer warm, but {_names(guests, warm_fail)} "
                                   f"require{'s' if len(warm_fail) == 1 else ''} warmth."})
        if len(ids) > t.capacity:
            out.append({"table": tid, "kind": "capacity", "guestIds": ids,
                        "locked": any(guests[i].locked for i in ids),
                        "message": f"{tid} now has {t.capacity} places for {len(ids)} seated guests."})
        wc = [i for i in ids if guests[i].needsWheelchair]
        if len(wc) > t.wheelchairSpaces:
            out.append({"table": tid, "kind": "wheelchair", "guestIds": wc,
                        "locked": any(guests[i].locked for i in wc),
                        "message": f"{tid} has {t.wheelchairSpaces} wheelchair place"
                                   f"{'' if t.wheelchairSpaces == 1 else 's'} for {len(wc)} "
                                   f"{'guest who needs' if len(wc) == 1 else 'guests who need'} one."})
    return out


def _names(guests, ids: list[str]) -> str:
    labels = [guests[i].label.split(" (")[0] for i in ids]
    return labels[0] if len(labels) == 1 else ", ".join(labels[:-1]) + f" and {labels[-1]}"


def check_import(event_id: str, body: dict) -> dict:
    """Check two CSV sheets and report problems row by row. Never writes anything."""
    from .csv_import import parse
    tables_csv, guests_csv = body.get("tablesCsv"), body.get("guestsCsv")
    if not isinstance(tables_csv, str) or not isinstance(guests_csv, str):
        raise ApiError(422, "invalidFields", "Send tablesCsv and guestsCsv as text.")
    if len(tables_csv) + len(guests_csv) > 300_000:
        raise ApiError(422, "tooLarge", "The sheets are larger than this prototype accepts (300 KB).")
    result = parse(tables_csv, guests_csv, event_id=event_id)
    out = {"ok": result["ok"], "problems": result["problems"][:200],
           "problemCount": len(result["problems"]), "saved": False}
    if result["ok"]:
        ev = result["event"]
        out["summary"] = {"tables": len(ev["tables"]), "places": sum(t["capacity"] for t in ev["tables"]),
                          "guests": len(ev["guests"]), "groups": len({g["groupId"] for g in ev["guests"]}),
                          "seated": sum(1 for g in ev["guests"] if g["initialTable"]),
                          "waiting": len(ev["lateGuestIds"]), "separations": len(ev["separatePairs"])}
    return out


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
        "evidence": {**result.stats, "seconds": round(result.seconds, 3),
                     "checks": check["checks"]},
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
    first = sum(m["count"] for m in moves if m["firstAssignment"])
    _log(new, "approve", f"Approved a plan: {proposal['moveCount']} existing guests move, "
                         f"{first} first seats.", proposalId=req.proposalId)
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
