"""Explain why no plan exists, and test remedies on a temporary copy before offering them.

Only certain, directly computed reasons are reported. A remedy such as "sit in
pairs" is offered only after a revised plan has passed the solver *and* the
independent validator; nothing is changed until the organiser confirms.
"""

from __future__ import annotations

import time

from .model import EventState, split_group_ids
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
    size = f"{len(g.members)} {'place' if len(g.members) == 1 else 'places'}"
    warmth = "warm " if g.needs_warmth else ""
    wheelchair = (f" including {g.wheelchair} wheelchair "
                  f"{'place' if g.wheelchair == 1 else 'places'}" if g.wheelchair else "")
    return f"{size} at one {warmth}table{wheelchair}"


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
    confirmed = state.confirmed_set()
    seen_conflicts = set()
    for a, b in state.separatePairs:
        if a not in confirmed or b not in confirmed:
            continue
        ga, gb = groups[guests[a].groupId], groups[guests[b].groupId]
        pair = tuple(sorted((ga.id, gb.id)))
        if ga.locked_table and ga.locked_table == gb.locked_table and pair not in seen_conflicts:
            seen_conflicts.add(pair)
            reasons.append({"kind": "lockedSeparation", "table": ga.locked_table,
                            "groupIds": list(pair),
                            "message": f"{title(ga)} and {title(gb)} must sit apart, but both "
                                       f"parties are promised {ga.locked_table}."})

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
            what = (f"{n} guests in locked parties for {tables[tid].capacity} places" if free[tid] < 0 else
                    f"{tables[tid].wheelchairSpaces} wheelchair places for "
                    f"{tables[tid].wheelchairSpaces - wc[tid]} guests in locked parties who need them")
            if free[tid] >= 0:  # only wheelchair places are short: release just those parties
                locked_here = [g for g in locked_here if g.wheelchair] or locked_here
            reasons.append({"kind": "lockedOverCapacity", "table": tid,
                            "groupIds": [g.id for g in locked_here],
                            "message": f"{tid} now has {what}. Review the table or its locks."})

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
            reasons.append({"kind": "noEligibleTable", "groupId": g.id,
                            "message": f"{title(g)} need {_needs_text(g)}. No table meets those "
                                       "requirements. Check the venue details and party size."})
        elif not fits[g.id]:
            open_tables = sorted((t for t in static[g.id] if free[t] > 0), key=lambda t: -free[t])
            msg = f"{title(g)} need {_needs_text(g)}."
            if open_tables:
                if g.wheelchair:
                    limits = ", ".join(f"{t} has {free[t]} free ({max(wc[t], 0)} wheelchair)"
                                       for t in open_tables[:4])
                else:
                    limits = _places(free, open_tables)
                msg += f" After locked parties, {limits}."
            else:
                msg += " No suitable table has room."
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
        shortage = (f"{people} people for {free[t]} places" if people > free[t] else
                    f"{chairs} wheelchair places needed with {wc[t]} available")
        msg = (f"{t} is the only table available to each of these parties individually: "
               + " and ".join(title(g) for g in gs) + f". Together they need more room, with {shortage}.")
        for g in anchored:
            msg += f" Only {t} offers {_needs_text(g)} for {title(g).split(' (')[0]}."
        others = sorted((x for x in free if x != t and free[x] > 0), key=lambda x: -free[x])
        if flexible and others:
            names = " and ".join(title(g).split(" (")[0] for g in flexible)
            msg += f" Elsewhere, {_places(free, others)} free. No alternative meets all needs for {names}."
        reasons.append({"kind": "tableContention", "table": t, "groupIds": [g.id for g in gs],
                        "flexibleGroupIds": [g.id for g in flexible], "message": msg})
    return reasons


def pair_parts(members: list[str]) -> list[list[str]]:
    return [members[i:i + 2] for i in range(0, len(members), 2)]


def tested_remedies(state: EventState, reasons: list[dict], time_limit: float = 2.0) -> list[dict]:
    """Test possible changes against a shared budget without modifying the approved chart."""
    if any(r["kind"] in ("totalCapacity", "wheelchairSupply") for r in reasons):
        return []  # Neither regrouping nor releasing a lock creates extra places.
    deadline = time.perf_counter() + time_limit
    groups = build_groups(state)
    guests = state.guest_map()
    candidates: list[str] = []
    releases = []
    for r in reasons:
        if r["kind"] == "tableContention":
            candidates += r["flexibleGroupIds"]
        elif r["kind"] in ("groupDoesNotFit", "noEligibleTable"):
            candidates.append(r["groupId"])
        elif r["kind"] == "lockedSeparation":
            # Ask for the least permission required, one party at a time.
            releases.extend((r["table"], (gid,)) for gid in r["groupIds"])
        elif r["kind"] in ("lockedNotWarm", "lockedOverCapacity"):
            releases.append((r["table"], tuple(r["groupIds"])))
    out = []
    for table, ids in dict.fromkeys(releases):
        if time.perf_counter() >= deadline:
            break
        trial = state.model_copy(deep=True)
        for gst in trial.guests:
            if gst.groupId in ids:
                gst.locked = False
        res = solve(trial, time_limit=max(0.0, deadline - time.perf_counter()))
        if res.status not in ("OPTIMAL", "FEASIBLE") or not check_assignment(trial, res.assignments)["ok"]:
            continue
        names = " and ".join(group_title(g, [guests[m].label for m in groups[g].members],
                                         state.groupNames).split(" (")[0] for g in ids)
        out.append({
            "kind": "unlockGroups",
            "groupIds": list(ids),
            "groupId": ids[0],
            "question": f"Can {names} move from {table}?",
            "outcome": f"Tested on a copy: releasing this promise gives a valid plan with {res.moves} "
                       f"existing guest{'s' if res.moves != 1 else ''} moving. Nothing changes until "
                       "you confirm.",
            "movesIfApplied": res.moves,
        })
    for gid in dict.fromkeys(candidates):
        if time.perf_counter() >= deadline:
            break
        g = groups[gid]
        if len(g.members) < 3 or g.locked_table:
            continue
        # A split command must partition the entire party, including pending
        # members. Never offer consent on behalf of someone who has not replied.
        if len(g.members) != sum(guest.groupId == gid for guest in state.guests):
            continue
        parts = pair_parts(g.members)
        trial = state.model_copy(deep=True)
        by_id = trial.guest_map()
        for new_id, part in zip(split_group_ids(state, gid, len(parts)), parts):
            for member in part:
                by_id[member].groupId = new_id
        res = solve(trial, time_limit=max(0.0, deadline - time.perf_counter()))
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
