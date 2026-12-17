"""Explain why no plan exists, and test remedies on a temporary copy before offering them.

Only certain, directly computed reasons are reported. A remedy such as "sit in
pairs" is offered only after a revised plan has passed the solver *and* the
independent validator; nothing is changed until the organiser confirms.
"""

from __future__ import annotations

from .model import EventState
from .moves import group_title
from .solver import GroupInfo, build_groups, eligible_tables, solve
from .validator import check_assignment


def _free_after_locks(state: EventState, groups: dict[str, GroupInfo]):
    free = {t.id: t.capacity for t in state.tables}
    wc = {t.id: t.wheelchairSpaces for t in state.tables}
    for g in groups.values():
        if g.locked_table and g.locked_table in free:
            free[g.locked_table] -= len(g.members)
            wc[g.locked_table] -= g.wheelchair
    return free, wc


def _needs_text(g: GroupInfo) -> str:
    if g.needs_warmth and g.wheelchair:
        return "the only warm table with a wheelchair place"
    if g.needs_warmth:
        return "the only warm table with room"
    if g.wheelchair:
        return "the only table with a wheelchair place"
    return ""


def _places(free: dict[str, int], tables: list[str]) -> str:
    items = [f"{t} has {free[t]}" for t in tables[:4]]
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + f" and {items[-1]}"


def direct_checks(state: EventState) -> list[dict]:
    """Cheap, certain reasons: totals, wheelchair supply, groups that cannot fit, contention."""
    reasons: list[dict] = []
    groups = build_groups(state)
    guests = state.guest_map()

    def title(g: GroupInfo) -> str:
        return group_title(g.id, [guests[m].label for m in g.members], state.groupNames)

    total = sum(t.capacity for t in state.tables)
    if len(state.confirmedIds) > total:
        reasons.append({"kind": "totalCapacity",
                        "message": f"{len(state.confirmedIds)} confirmed guests for {total} places."})
    need_wc = sum(g.wheelchair for g in groups.values())
    have_wc = sum(t.wheelchairSpaces for t in state.tables)
    if need_wc > have_wc:
        reasons.append({"kind": "wheelchairSupply",
                        "message": f"{need_wc} guests need wheelchair places; the venue has {have_wc}."})

    free, wc = _free_after_locks(state, groups)
    tables = state.table_map()

    # Promises that the venue can no longer keep (a heater failed, a table shrank).
    for g in groups.values():
        t = tables.get(g.locked_table or "")
        if t and g.needs_warmth and t.warmth != "warm":
            who = [guests[m].label.split(" (")[0] for m in g.members if guests[m].needsWarmth]
            reasons.append({"kind": "lockedNotWarm", "groupId": g.id, "table": t.id,
                            "groupIds": [g.id],
                            "message": f"{title(g).split(' (')[0]} are promised {t.id}, which is no "
                                       f"longer warm, and {' and '.join(who)} require"
                                       f"{'s' if len(who) == 1 else ''} warmth."})
    for tid in tables:
        if free[tid] < 0 or wc[tid] < 0:
            locked_here = [g for g in groups.values() if g.locked_table == tid]
            n = sum(len(g.members) for g in locked_here)
            what = (f"{n} promised guests for {tables[tid].capacity} places" if free[tid] < 0 else
                    f"more wheelchair users than its {tables[tid].wheelchairSpaces} wheelchair places")
            if free[tid] >= 0:  # only wheelchair places are short: release just those parties
                locked_here = [g for g in locked_here if g.wheelchair] or locked_here
            reasons.append({"kind": "lockedOverCapacity", "table": tid,
                            "groupIds": [g.id for g in locked_here],
                            "message": f"{tid} now has {what}. Some promised guests must move."})

    most_wc = max((t.wheelchairSpaces for t in state.tables), default=0)
    for g in groups.values():
        if g.locked_table and g.wheelchair > most_wc:
            reasons.append({"kind": "noEligibleTable", "groupId": g.id,
                            "message": f"{title(g)} need {g.wheelchair} wheelchair places at one table; "
                                       f"the most any table offers is {most_wc}. They would need to sit "
                                       "in smaller parties, or the venue team could add a place."})

    movable = [g for g in groups.values() if not g.locked_table]
    static = {g.id: eligible_tables(state, g) for g in movable}
    fits = {g.id: [t for t in static[g.id] if free[t] >= len(g.members) and wc[t] >= g.wheelchair]
            for g in movable}

    for g in movable:
        if not static[g.id]:
            need = ("a warm table with a wheelchair place" if g.needs_warmth and g.wheelchair else
                    "a warm table" if g.needs_warmth else
                    f"{g.wheelchair} wheelchair place{'s' if g.wheelchair != 1 else ''} at one table"
                    if g.wheelchair else f"a table for {len(g.members)}")
            reasons.append({"kind": "noEligibleTable", "groupId": g.id,
                            "message": f"{title(g)} need {need}, and no table in the venue "
                                       "offers that now. Check the venue details and requirements."})
        elif not fits[g.id]:
            open_tables = sorted((t for t in static[g.id] if free[t] > 0), key=lambda t: -free[t])
            msg = f"{title(g)} need {len(g.members)} places at one table."
            msg += (f" After locked guests, {_places(free, open_tables)}." if open_tables
                    else " No suitable table has room.")
            reasons.append({"kind": "groupDoesNotFit", "groupId": g.id, "size": len(g.members),
                            "freeByTable": {t: free[t] for t in open_tables}, "message": msg})

    # Several groups whose only possible table is the same one.
    by_table: dict[str, list[GroupInfo]] = {}
    for g in movable:
        if len(fits[g.id]) == 1:
            by_table.setdefault(fits[g.id][0], []).append(g)
    for t, gs in by_table.items():
        people = sum(len(g.members) for g in gs)
        chairs = sum(g.wheelchair for g in gs)
        if len(gs) < 2 or (people <= free[t] and chairs <= wc[t]):
            continue
        gs.sort(key=lambda g: len(static[g.id]))
        anchored = [g for g in gs if len(static[g.id]) == 1]
        flexible = [g for g in gs if len(static[g.id]) > 1]
        msg = (f"{t} is the only table with room for " + " and ".join(title(g) for g in gs)
               + f": {people} people for {free[t]} places.")
        for g in anchored:
            need = _needs_text(g)
            msg += f" {title(g).split(' (')[0]} must sit at {t}" + (f", {need}." if need else ".")
        others = sorted((x for x in free if x != t and free[x] > 0), key=lambda x: -free[x])
        if flexible and others:
            names = " and ".join(title(g).split(" (")[0] for g in flexible)
            msg += f" Elsewhere, {_places(free, others)} free, so {names} cannot sit together there."
        reasons.append({"kind": "tableContention", "table": t, "groupIds": [g.id for g in gs],
                        "flexibleGroupIds": [g.id for g in flexible], "message": msg})
    return reasons


def pair_parts(members: list[str]) -> list[list[str]]:
    return [members[i:i + 2] for i in range(0, len(members), 2)]


def tested_remedies(state: EventState, reasons: list[dict], time_limit: float = 2.0) -> list[dict]:
    """Try splitting a stuck, flexible group into pairs on a copy; offer only checked results."""
    groups = build_groups(state)
    guests = state.guest_map()
    candidates: list[str] = []
    for r in reasons:
        if r["kind"] == "tableContention":
            candidates += r["flexibleGroupIds"]
        elif r["kind"] == "groupDoesNotFit":
            candidates.append(r["groupId"])
    out = []
    for r in reasons:
        if r["kind"] not in ("lockedNotWarm", "lockedOverCapacity"):
            continue
        trial = state.model_copy(deep=True)
        ids = set(r["groupIds"])
        for gst in trial.guests:
            if gst.groupId in ids:
                gst.locked = False
        res = solve(trial, time_limit=time_limit)
        if res.status not in ("OPTIMAL", "FEASIBLE") or not check_assignment(trial, res.assignments)["ok"]:
            continue
        names = " and ".join(group_title(g, [guests[m].label for m in groups[g].members],
                                         state.groupNames).split(" (")[0] for g in r["groupIds"])
        out.append({
            "kind": "unlockGroups",
            "groupIds": r["groupIds"],
            "groupId": r["groupIds"][0],
            "question": f"Can {names} move from {r['table']}?",
            "outcome": f"Tested on a copy: releasing this promise gives a valid plan with {res.moves} "
                       f"existing guest{'s' if res.moves != 1 else ''} moving. Nothing changes until "
                       "you confirm.",
            "movesIfApplied": res.moves,
        })
    for gid in dict.fromkeys(candidates):
        g = groups[gid]
        if len(g.members) < 3 or g.locked_table:
            continue
        parts = pair_parts(g.members)
        trial = state.model_copy(deep=True)
        for i, part in enumerate(parts, 1):
            for gst in trial.guests:
                if gst.id in part:
                    gst.groupId = f"{g.id}-{i}"
        res = solve(trial, time_limit=time_limit)
        if res.status not in ("OPTIMAL", "FEASIBLE"):
            continue
        if not check_assignment(trial, res.assignments)["ok"]:
            continue
        name = group_title(g.id, [guests[m].label for m in g.members], state.groupNames)
        out.append({
            "kind": "splitGroup",
            "groupId": g.id,
            "parts": parts,
            "question": f"Can {name} sit in pairs?",
            "outcome": f"Tested on a copy: a valid plan exists with {res.moves} existing guest"
                       f"{'s' if res.moves != 1 else ''} moving. Nothing changes until you confirm.",
            "movesIfApplied": res.moves,
        })
    return out


def explain(state: EventState) -> dict:
    reasons = direct_checks(state)
    remedies = tested_remedies(state, reasons)
    if not reasons:
        reasons = [{"kind": "rulesConflict",
                    "message": "The current rules conflict. Review locks, separations and group "
                               "requirements."}]
    return {"reasons": reasons, "remedies": remedies}
