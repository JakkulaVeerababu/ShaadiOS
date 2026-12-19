"""Keep physical movement separate from the destination chart.

An approval is a plan. Until an usher ticks a step, its guests are assumed
to be at the previous table (or still at the entrance). Never give ushers
draft destinations or the reasons for individual seating requirements.
"""

from __future__ import annotations

from collections import Counter
from unicodedata import normalize

from .model import EventState
from .moves import build_moves
from .storage import get_store


def active_steps(state: EventState) -> list[dict]:
    """Drop cancelled guests without renumbering other open directions."""
    moves = state.handoff
    if moves and "guestIds" not in moves[0] and state.lastApprovalId:
        previous = get_store().get_proposal(state.eventId, state.lastApprovalId)
        moves = previous.get("moves", []) if previous else []
    steps = []
    for step in moves:
        ids = [i for i in step["guestIds"] if state.assignments.get(i) == step["to"]]
        if ids:
            steps.append({**step, "guestIds": ids})
    return steps


def _pending_routes(steps: list[dict]) -> list[tuple]:
    return [(s["from"], s["to"], frozenset(s["guestIds"]), s["coordinated"])
            for s in steps if s.get("status") != "done"]


def needs_route_review(state: EventState) -> bool:
    """After an edit, a safe final chart can still require a different transfer order."""
    if not state.handoff or state.approvedRevision == state.revision:
        return False
    current = _pending_routes(active_steps(state))
    if not current:
        return False
    rebuilt, _ = reconcile(state, state.assignments)
    return current != _pending_routes(rebuilt)


def reconcile(state: EventState, target: dict[str, str]) -> tuple[list[dict], bool]:
    """Reorder unfinished directions from their real origins to the new destinations."""
    positions = dict(state.assignments)
    completed = []
    claimed = set()
    rerouted = set()
    previous = active_steps(state)
    for step in previous:
        if step.get("status") == "done":
            # Preserve the completed record, unless the guest moves again. The
            # new plan now depends on that progress, so this tick is final.
            ids = [i for i in step["guestIds"] if target.get(i) == step["to"]]
            if ids:
                completed.append({**step, "guestIds": ids, "settled": True})
            continue
        if step.get("status") == "acknowledged":
            claimed.add((step["from"], step["to"], frozenset(step["guestIds"])))
        for gid in step["guestIds"]:
            if step.get("rerouted") or target.get(gid) != step["to"]:
                rerouted.add(gid)
            if step["from"] is None:
                positions.pop(gid, None)
            else:
                positions[gid] = step["from"]

    physical = state.model_copy(update={"assignments": positions})
    steps = completed
    for move in build_moves(physical, target):
        ids = frozenset(move["guestIds"])
        acknowledged = (move["from"], move["to"], ids) in claimed
        steps.append({
            "guestIds": move["guestIds"], "from": move["from"], "to": move["to"],
            "coordinated": move["coordinated"] or bool(ids & rerouted),
            **({"rerouted": True} if ids & rerouted else {}),
            "status": "acknowledged" if acknowledged else "pending",
        })
    for order, step in enumerate(steps, 1):
        step["order"] = order
    old = _pending_routes(previous)
    return steps, bool(old) and (state.directionsRevised or old != _pending_routes(steps))


def can_update(steps: list[dict], order: int, status: str) -> bool:
    """Complete in safe order. Undo the last tick before revisiting earlier ones."""
    idx = next((n for n, step in enumerate(steps) if step["order"] == order), None)
    if idx is None or steps[idx].get("settled"):
        return False
    if steps[idx].get("status") == "done":
        return (status == "pending"
                and not any(s.get("status") == "done" for s in steps[idx + 1:]))
    return all(s.get("status") == "done" for s in steps[:idx])


def instruction_view(state: EventState, paused: bool) -> dict:
    def key(label: str) -> str:
        return " ".join(normalize("NFKC", label).split()).lower()

    result = {
        "eventId": state.eventId, "revision": state.revision, "approvedRevision": state.approvedRevision,
        "progressVersion": state.progressVersion, "revised": state.directionsRevised,
        "paused": paused, "instructions": [],
    }
    if paused or not state.lastApprovalId:
        return result
    guests = state.guest_map()
    counts = Counter(key(g.label) for g in state.guests)
    for step in active_steps(state):
        labels = []
        for gid in step["guestIds"]:
            label = guests[gid].label
            labels.append(f"{label} · {gid}" if counts[key(label)] > 1 else label)
        result["instructions"].append({
            "order": step["order"], "from": step["from"], "to": step["to"],
            "coordinated": step["coordinated"], "labels": labels,
            "status": step.get("status", "pending"), "settled": step.get("settled", False),
        })
    return result
