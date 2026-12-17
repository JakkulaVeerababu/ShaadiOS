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
        arriving[it["to"]].append(it["groupId"])
    seated_at: dict[str, int] = defaultdict(int)
    for tid in state.assignments.values():
        seated_at[tid] += 1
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
        else:
            incoming = [g for g in arriving.get(it["from"], []) if g != it["groupId"]]
            it["reason"] = (f"Frees {it['count']} place{'s' if it['count'] != 1 else ''} at "
                            f"{it['from']} for {' and '.join(group_name(g, state.groupNames) for g in incoming)}."
                            if incoming else f"Moves to {it['to']}.")

    # Simulate occupancy and order moves so each destination has room first.
    occupancy: dict[str, int] = defaultdict(int)
    for gid, tid in state.assignments.items():
        occupancy[tid] += 1
    pending = sorted(items, key=lambda i: (i["firstAssignment"], i["from"] or "", i["to"]))
    ordered: list[dict] = []
    while pending:
        for it in pending:
            if occupancy[it["to"]] + it["count"] <= tables[it["to"]].capacity:
                occupancy[it["to"]] += it["count"]
                if it["from"]:
                    occupancy[it["from"]] -= it["count"]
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
