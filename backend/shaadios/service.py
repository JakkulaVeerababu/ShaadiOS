"""Business operations behind the API. The browser never writes the chart directly."""

from __future__ import annotations

import os
import time
import uuid
from collections import Counter
from datetime import datetime, timezone

from pydantic import Field, StrictBool, ValidationError

from .explain import explain
from .handoff import active_steps, can_update, instruction_view, needs_route_review, reconcile
from .model import (AddGuest, AddSeparation, Guest, RemoveSeparation, UpdateGuest,
                    ApprovalRequest, CancelGroup, ConfirmGroup, UpdateTable, EventFile, EventState, LockGroup,
                    HandoffRequest, ManualMove, PatchRequest, ProposalRequest, SplitGroup, UnlockGroup,
                    Strict, check_event_file, check_groups_and_pairs, split_group_ids, state_from_file)
from .messaging import enabled as messaging_enabled
from .moves import build_moves, group_name
from .solver import SolveResult, build_groups, solve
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
        if current.revision == expected and current.progressVersion != state.progressVersion:
            raise ApiError(409, "progressChanged", "An usher saved progress. Refresh before saving again.",
                           {"currentRevision": current.revision}) from exc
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
    if replace:
        get_store().delete_event(ev.eventId)
    return _insert_event(ev)


def _insert_event(ev: EventFile, *, confirm_unseated: bool = False) -> dict:
    """Insert a fully validated event in one conditional write, never replacing another event."""
    state = state_from_file(ev)
    if confirm_unseated:
        state.confirmedIds = [g.id for g in state.guests]
    _log(state, "seed", f"Wedding loaded: {len(state.confirmedIds)} confirmed guests at {len(state.tables)} tables.")
    try:
        get_store().put_state(state.model_dump(), expected_revision=None)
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
        "messagingEnabled": messaging_enabled(),
        "groupNames": state.groupNames,
        "attention": attention(state),
        "history": list(reversed(state.history)),
    }


def storage_label() -> str:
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
        group_ids = split_group_ids(new, cmd.groupId, len(cmd.parts))
        for gid, part in zip(group_ids, cmd.parts):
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
        if cmd.groupId is not None:
            members = [g for g in state.guests if g.groupId == cmd.groupId]
            if not members:
                raise ApiError(404, "groupNotFound", f"No group {cmd.groupId}.")
            if any(g.locked for g in members):
                raise ApiError(422, "groupLocked", "This party has a promised table. Agree on a change and "
                               "unlock it, or add the walk-in as a separate party.")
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
    seated_by_group: dict[str, dict[str, list[str]]] = {}
    for gid, tid in state.assignments.items():
        seated_by_table.setdefault(tid, []).append(gid)
        seated_by_group.setdefault(guests[gid].groupId, {}).setdefault(tid, []).append(gid)
    for a, b in state.separatePairs:
        table = state.assignments.get(a)
        if table and table == state.assignments.get(b):
            out.append({"table": table, "kind": "separation", "guestIds": [a, b],
                        "locked": guests[a].locked or guests[b].locked,
                        "message": f"{_names(guests, [a, b])} must sit apart but share {table}."})
    for group, by_table in seated_by_group.items():
        if len(by_table) > 1:
            for tid, ids in by_table.items():
                out.append({"table": tid, "kind": "group", "guestIds": ids,
                            "locked": any(guests[i].locked for i in ids),
                            "message": f"{group_name(group, state.groupNames)} must sit together "
                                       f"but are spread across {', '.join(sorted(by_table))}."})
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


def _parse_sheets(event_id: str, body: dict) -> dict:
    from .csv_import import parse
    tables_csv, guests_csv = body.get("tablesCsv"), body.get("guestsCsv")
    if not isinstance(tables_csv, str) or not isinstance(guests_csv, str):
        raise ApiError(422, "invalidFields", "Send tablesCsv and guestsCsv as text.")
    if len(tables_csv.encode("utf-8")) + len(guests_csv.encode("utf-8")) > 300_000:
        raise ApiError(422, "tooLarge", "The sheets are larger than this prototype accepts (300 KB).")
    return parse(tables_csv, guests_csv, event_id=event_id)


def check_import(event_id: str, body: dict) -> dict:
    """Check two CSV sheets and report problems row by row. Never writes anything."""
    result = _parse_sheets(event_id, body)
    out = {"ok": result["ok"], "problems": result["problems"][:200],
           "problemCount": len(result["problems"]), "saved": False}
    if result["ok"]:
        ev = result["event"]
        out["summary"] = {"tables": len(ev["tables"]), "places": sum(t["capacity"] for t in ev["tables"]),
                          "guests": len(ev["guests"]), "groups": len({g["groupId"] for g in ev["guests"]}),
                          "seated": sum(1 for g in ev["guests"] if g["initialTable"]),
                          "waiting": len(ev["lateGuestIds"]), "separations": len(ev["separatePairs"])}
    return out


class ImportRequest(Strict):
    name: str = Field(min_length=1, max_length=100, pattern=r"\S")
    tablesCsv: str
    guestsCsv: str
    confirmUnseated: StrictBool = True


def create_import(event_id: str, body: dict) -> dict:
    """Create an isolated local event from the submitted sheets, never from a client-side preview."""
    if os.environ.get("SHAADIOS_LOCAL", "1") != "1":
        raise ApiError(403, "localOnly", "Creating a wedding from sheets is available locally only.")
    request = ImportRequest.model_validate(body)
    new_id = f"w-{uuid.uuid4().hex}"
    result = _parse_sheets(new_id, body)
    if not result["ok"]:
        raise ApiError(422, "invalidSheets", "Correct the sheets before creating a wedding.",
                       result["problems"][:200])
    event = EventFile.model_validate({**result["event"], "name": request.name.strip()})
    return _insert_event(event, confirm_unseated=request.confirmUnseated)


def _manual_plan(state: EventState, manual: ManualMove) -> SolveResult:
    """Construct one exact placement on a copy. The standard verifier and approval flow follow."""
    start = time.perf_counter()
    tables = state.table_map()
    confirmed = state.confirmed_set()

    def party(group_id: str) -> tuple[list[Guest], str | None]:
        members = [g for g in state.guests if g.groupId == group_id]
        if not members:
            raise ApiError(422, "invalidManualMove", "Choose a party on the current guest list.")
        name = group_name(group_id, state.groupNames)
        if any(g.id not in confirmed for g in members):
            raise ApiError(422, "invalidManualMove", f"Confirm all RSVPs for {name} first.")
        if any(g.locked for g in members):
            raise ApiError(422, "invalidManualMove",
                           f"{name} has a promised seat. Agree on a change and unlock the party first.")
        origins = {state.assignments.get(g.id) for g in members}
        if len(origins) != 1:
            raise ApiError(422, "invalidManualMove",
                           f"{name} has mixed starting positions. Use Find a plan to seat them together.")
        return members, origins.pop()

    target = manual.tableId
    if target not in tables or not tables[target].capacity:
        raise ApiError(422, "invalidManualMove", "Select an open destination table.")
    first, origin = party(manual.groupId)
    if origin == target:
        raise ApiError(422, "invalidManualMove", f"This party is already at {target}. Choose another table.")
    seats = {**state.assignments, **{g.id: target for g in first}}
    if manual.swapGroupId is not None:
        if origin is None:
            raise ApiError(422, "invalidManualMove",
                           "A waiting party can take free seats. Choose a seated party for a swap.")
        second, other_origin = party(manual.swapGroupId)
        if other_origin != target:
            raise ApiError(422, "invalidManualMove", f"Select the other party from {target}.")
        seats.update({g.id: origin for g in second})
    if confirmed - seats.keys():
        raise ApiError(422, "invalidManualMove",
                       "Other guests are still waiting. Use Find a plan to seat everyone.")

    groups = build_groups(state)
    unlocked = [g for g in groups.values() if not g.locked_table]
    stats = {
        "groups": len(groups), "tables": len(tables), "lockedGroups": len(groups) - len(unlocked),
        "movableGroups": len(unlocked), "movableGuests": sum(len(g.members) for g in unlocked),
        "decisions": 0, "ruledOut": 0, "constraints": 0, "lowerBound": None, "workers": 0,
    }
    moved = sum(seats[gid] != tid for gid, tid in state.assignments.items())
    unmet = sum(g.id in confirmed and g.prefersWarmth and not g.needsWarmth and
                tables[seats[g.id]].warmth != "warm" for g in state.guests)
    return SolveResult("FEASIBLE", seats, moves=moved, unmet_preferences=unmet,
                       stats=stats, seconds=time.perf_counter() - start)


def create_proposal(event_id: str, body: dict) -> dict:
    req = ProposalRequest.model_validate(body)
    state = _load(event_id)
    if req.baseRevision != state.revision:
        raise _stale(state, req.baseRevision)
    issues = check_groups_and_pairs(state.guests, state.separatePairs, state.assignments)
    if issues:
        raise ApiError(422, "contradictoryInput", "The current rules contradict each other.", issues)

    if "manual" in body and (req.manual is None or
                             ("swapGroupId" in req.manual.model_fields_set and req.manual.swapGroupId is None)):
        raise ApiError(422, "invalidManualMove", "Choose a party and a destination table.")
    result = _manual_plan(state, req.manual) if req.manual else solve(state, time_limit=req.timeLimitSeconds)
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
    if req.manual:
        if not check["ok"]:
            issue = check["violations"][0]
            suggestion = {
                "wheelchair": "Choose a table with more wheelchair spaces.",
                "warmth": "Choose a warm destination.",
                "splitGroup": "Use Find a plan to seat everyone together.",
            }.get(issue["kind"], "Choose a different table or swap.")
            raise ApiError(422, "invalidManualMove", f"{issue['message']} {suggestion}", check["violations"])
        out["message"] = "Manual change passes all 7 seating checks."
    moves = build_moves(state, result.assignments)
    claimed_moved = sum(m["count"] for m in moves if not m["firstAssignment"])
    claimed_first = sum(m["count"] for m in moves if m["firstAssignment"])
    if (not check["ok"] or claimed_moved != check["counts"]["moved"] or claimed_moved != result.moves
            or claimed_first != check["counts"]["firstAssignments"]):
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
        "comfortStatus": result.comfort_status,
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
    if not moves and state.approvedRevision == state.revision:
        return {"alreadyApplied": True, **view(state)}
    new = state.model_copy(deep=True)
    new.assignments = dict(proposal["assignments"])
    new.revision = state.revision + 1
    new.lastApprovalId = req.proposalId
    new.approvedRevision = new.revision
    first = sum(m["count"] for m in moves if m["firstAssignment"])
    _log(new, "approve", f"Approved a plan: {proposal['moveCount']} existing guests move, "
                         f"{first} first seats.", proposalId=req.proposalId)
    new.handoff, new.directionsRevised = reconcile(state, new.assignments)
    _save(new, state.revision)
    return {"alreadyApplied": False, **view(new)}


def dispatch_message(event_id: str, body: dict) -> dict:
    """An explicit, organizer-approved send for a saved revision only."""
    from .messaging import dispatch

    return dispatch(event_id, body)


def handoff(event_id: str) -> dict:
    """Usher view: approved destinations only. No drafts, rules, needs or notes."""
    state = _load(event_id)
    return instruction_view(state, paused=bool(attention(state)) or needs_route_review(state))


def update_handoff(event_id: str, body: dict) -> dict:
    """Record one physical step without granting permission to change the chart."""
    req = HandoffRequest.model_validate(body)
    state = _load(event_id)
    if req.baseRevision != state.revision:
        raise _stale(state, req.baseRevision)
    if not state.lastApprovalId or attention(state) or needs_route_review(state):
        raise ApiError(409, "paused", "Check the current directions with the organiser.")
    if req.progressVersion != state.progressVersion:
        raise ApiError(409, "progressChanged", "The instructions changed. Refresh before continuing.")
    steps = active_steps(state)
    if not can_update(steps, req.order, req.status):
        raise ApiError(422, "invalidStep", "Follow the steps in order and undo only the last completed step.")
    state.handoff = [{**s, "status": req.status} if s["order"] == req.order else s for s in steps]
    state.progressVersion += 1
    try:
        get_store().put_state(state.model_dump(), state.revision, expected_progress=req.progressVersion)
    except ConflictError as exc:
        raise ApiError(409, "progressChanged", "The instructions changed. Refresh before continuing.") from exc
    return instruction_view(state, paused=needs_route_review(state))
