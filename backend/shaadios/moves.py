"""Turn a candidate chart into usher instructions, ordered so each destination has room."""

from __future__ import annotations

from collections import defaultdict

from .model import EventState


def group_name(group_id: str, names: dict[str, str] | None = None) -> str:
    """Display name for a group; split parts like COUSINS-2 read 'Cousins, part 2'."""
    names = names or {}
    if group_id in names:
        return names[group_id]
    base, _, part = group_id.rpartition("-")
    if base and part.isdigit() and base in names:
        return f"{names[base]}, part {part}"
    return group_id.replace("-", " ").title()


def group_title(group_id: str, labels: list[str], names_map: dict[str, str] | None = None) -> str:
    first = [label.split(" (")[0].split(" ")[0] for label in labels]
    if len(first) <= 3:
        names = ", ".join(first)
    else:
        names = ", ".join(first[:2]) + f" and {len(first) - 2} more"
    return f"{group_name(group_id, names_map)} ({names})"


def build_moves(state: EventState, candidate: dict[str, str]) -> list[dict]:
    guests = state.guest_map()
    tables = state.table_map()
    parties: dict[tuple[str, str | None, str], list[str]] = defaultdict(list)
    for gid, to in candidate.items():
        frm = state.assignments.get(gid)
        if frm != to:
            parties[(guests[gid].groupId, frm, to)].append(gid)

    items = []
    for (group, frm, to), ids in parties.items():
        labels = [guests[i].label for i in ids]
        items.append({
            "groupId": group,
            "title": group_title(group, labels, state.groupNames),
            "guestIds": ids,
            "labels": labels,
            "from": frm,
            "to": to,
            "count": len(ids),
            "firstAssignment": frm is None,
        })

    # Who is arriving at each table, for the "why" text.
    arriving: dict[str, list[str]] = defaultdict(list)
    for it in items:
        if it["groupId"] not in arriving[it["to"]]:
            arriving[it["to"]].append(it["groupId"])
    seated_at: dict[str, int] = defaultdict(int)
    wheelchair_at: dict[str, int] = defaultdict(int)
    group_tables: dict[str, set[str]] = defaultdict(set)
    for gid, tid in state.assignments.items():
        seated_at[tid] += 1
        wheelchair_at[tid] += guests[gid].needsWheelchair
        group_tables[guests[gid].groupId].add(tid)
    apart: dict[str, set[str]] = defaultdict(set)
    for a, b in state.separatePairs:
        if a in candidate and b in candidate:
            apart[a].add(b)
            apart[b].add(a)
    for it in items:
        src = tables.get(it["from"]) if it["from"] else None
        warm_need = [guests[i].label.split(" (")[0] for i in it["guestIds"] if guests[i].needsWarmth]
        if it["firstAssignment"]:
            it["reason"] = "First assignment for a newly confirmed party."
        elif src and warm_need and src.warmth != "warm":
            it["reason"] = (f"{src.id} is no longer warm and {' and '.join(warm_need)} "
                            f"require{'s' if len(warm_need) == 1 else ''} warmth; {it['to']} is warm.")
        elif src and seated_at[src.id] > src.capacity:
            it["reason"] = (f"{src.id} now has {src.capacity} usable place{'s' if src.capacity != 1 else ''}"
                            f" for {seated_at[src.id]} seated guests.")
        elif src and wheelchair_at[src.id] > src.wheelchairSpaces and any(
                guests[i].needsWheelchair for i in it["guestIds"]):
            it["reason"] = (f"{src.id} has too few wheelchair places. "
                            f"{it['to']} can accommodate this party.")
        elif src and any(state.assignments.get(other) == src.id
                         for i in it["guestIds"] for other in apart[i]):
            it["reason"] = f"Resolves a sit-apart rule at {src.id}."
        elif it["to"] in group_tables[it["groupId"]]:
            it["reason"] = f"Reunites this party at {it['to']}."
        else:
            incoming = [g for g in arriving.get(it["from"], []) if g != it["groupId"]]
            it["reason"] = (f"Frees {it['count']} place{'s' if it['count'] != 1 else ''} at "
                            f"{it['from']} for {' and '.join(group_name(g, state.groupNames) for g in incoming)}."
                            if incoming else f"Moves to {it['to']}.")

    # A vacant chair is not necessarily a vacant wheelchair place. Simulate
    # both resources and wait for any sit-apart guests to leave first.
    positions = dict(state.assignments)
    pending = sorted(items, key=lambda i: (i["firstAssignment"], i["from"] or "", i["to"]))
    ordered: list[dict] = []
    while pending:
        for it in pending:
            dest = tables[it["to"]]
            needed = sum(guests[i].needsWheelchair for i in it["guestIds"])
            if (seated_at[dest.id] + it["count"] <= dest.capacity
                    and wheelchair_at[dest.id] + needed <= dest.wheelchairSpaces
                    and not any(positions.get(other) == dest.id
                                for i in it["guestIds"] for other in apart[i])):
                seated_at[dest.id] += it["count"]
                wheelchair_at[dest.id] += needed
                for i in it["guestIds"]:
                    positions[i] = dest.id
                if it["from"]:
                    seated_at[it["from"]] -= it["count"]
                    wheelchair_at[it["from"]] -= needed
                it["coordinated"] = False
                ordered.append(it)
                pending.remove(it)
                break
        else:
            # A swap with no free space: flag for hands-on coordination.
            for it in pending:
                it["coordinated"] = True
                ordered.append(it)
            break
    for n, it in enumerate(ordered, 1):
        it["order"] = n
    return ordered
