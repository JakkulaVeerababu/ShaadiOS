"""Independent rule checker.

Written separately from solver.py on purpose (it imports nothing from it), so a
mistake in the optimisation model has a chance to surface before approval.
It works guest by guest on the final assignment rather than on groups.
"""

from __future__ import annotations

from .model import EventState


def check_assignment(state: EventState, candidate: dict[str, str]) -> dict:
    violations: list[dict] = []

    def bad(kind: str, message: str, **detail) -> None:
        violations.append({"kind": kind, "message": message, **detail})

    tables = {t.id: t for t in state.tables}
    guests = {g.id: g for g in state.guests}
    confirmed = set(state.confirmedIds)

    # Every confirmed guest exactly once, nobody else, only real tables.
    for gid, tid in candidate.items():
        if gid not in guests:
            bad("unknownGuest", f"Unknown guest {gid}.", guest=gid)
        elif gid not in confirmed:
            bad("notConfirmed", f"{gid} is not confirmed but has a table.", guest=gid)
        if tid not in tables:
            bad("unknownTable", f"Unknown table {tid}.", guest=gid, table=tid)
    for gid in confirmed:
        if gid not in candidate:
            bad("missingGuest", f"Confirmed guest {gid} has no table.", guest=gid)

    seated = {gid: tid for gid, tid in candidate.items() if gid in guests and tid in tables}

    # Groups stay together.
    group_tables: dict[str, set[str]] = {}
    for gid, tid in seated.items():
        group_tables.setdefault(guests[gid].groupId, set()).add(tid)
    for group, tids in group_tables.items():
        if len(tids) > 1:
            bad("splitGroup", f"Group {group} is split across {', '.join(sorted(tids))}.", group=group)

    # Locks keep the approved table.
    for gid, g in guests.items():
        if g.locked and gid in confirmed and seated.get(gid) != state.assignments.get(gid):
            bad("brokenLock", f"Locked guest {gid} moved from {state.assignments.get(gid)} to "
                f"{seated.get(gid)}.", guest=gid)

    # Capacity, wheelchair places and required warmth.
    count: dict[str, int] = {}
    wheel: dict[str, int] = {}
    for gid, tid in seated.items():
        count[tid] = count.get(tid, 0) + 1
        if guests[gid].needsWheelchair:
            wheel[tid] = wheel.get(tid, 0) + 1
        if guests[gid].needsWarmth and tables[tid].warmth != "warm":
            bad("warmth", f"{gid} requires a warm table but is at {tid} ({tables[tid].warmth}).",
                guest=gid, table=tid)
    for tid, n in count.items():
        if n > tables[tid].capacity:
            bad("capacity", f"{tid} has {n} guests for {tables[tid].capacity} places.", table=tid)
    for tid, n in wheel.items():
        if n > tables[tid].wheelchairSpaces:
            bad("wheelchair", f"{tid} needs {n} wheelchair places but has "
                f"{tables[tid].wheelchairSpaces}.", table=tid)

    # Separations.
    for pair in state.separatePairs:
        if len(pair) == 2 and pair[0] in seated and pair[1] in seated:
            if seated[pair[0]] == seated[pair[1]]:
                bad("separation", f"{pair[0]} and {pair[1]} must sit apart.", table=seated[pair[0]])

    moved = sorted(gid for gid, tid in seated.items()
                   if gid in state.assignments and state.assignments[gid] != tid)
    first = sorted(gid for gid in seated if gid not in state.assignments)
    previously = sum(1 for gid in confirmed if gid in state.assignments)
    return {
        "ok": not violations,
        "violations": violations,
        "movedGuestIds": moved,
        "firstAssignmentIds": first,
        "counts": {
            "confirmed": len(confirmed),
            "previouslyAssigned": previously,
            "moved": len(moved),
            "unchanged": previously - len(moved),
            "firstAssignments": len(first),
            "assignedAfter": len(seated),
            "waitingAfter": len(confirmed) - len([g for g in seated if g in confirmed]),
        },
    }
