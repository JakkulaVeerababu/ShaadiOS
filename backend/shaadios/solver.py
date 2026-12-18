"""CP-SAT model: assign whole groups to tables, moving as few seated guests as possible.

x(g, t) = 1 assigns every confirmed member of group g to table t.
Objective 1: minimise existing guests whose table changes.
Objective 2 (only if objective 1 is proven): keep that count fixed and minimise
unmet optional warmth preferences.
"""

from __future__ import annotations

import time
from collections import defaultdict
from dataclasses import dataclass, field

from ortools.sat.python import cp_model

from .model import EventState

STATUS = {
    cp_model.OPTIMAL: "OPTIMAL",
    cp_model.FEASIBLE: "FEASIBLE",
    cp_model.INFEASIBLE: "INFEASIBLE",
    cp_model.UNKNOWN: "UNKNOWN",
    cp_model.MODEL_INVALID: "MODEL_INVALID",
}


@dataclass
class GroupInfo:
    id: str
    members: list[str]
    wheelchair: int
    needs_warmth: bool
    locked_table: str | None
    prefers: int  # members who prefer (but do not require) warmth
    lock_conflict: bool = False


@dataclass
class SolveResult:
    status: str
    assignments: dict[str, str] = field(default_factory=dict)
    moves: int | None = None
    unmet_preferences: int | None = None
    comfort_status: str | None = None
    seconds: float = 0.0
    note: str | None = None
    stats: dict = field(default_factory=dict)


def build_groups(state: EventState) -> dict[str, GroupInfo]:
    guests = state.guest_map()
    confirmed = state.confirmed_set()
    members: dict[str, list[str]] = defaultdict(list)
    for g in state.guests:
        if g.id in confirmed:
            members[g.groupId].append(g.id)
    out: dict[str, GroupInfo] = {}
    for gid, ids in members.items():
        locked = {state.assignments.get(i) for i in ids if guests[i].locked}
        out[gid] = GroupInfo(
            id=gid,
            members=ids,
            wheelchair=sum(guests[i].needsWheelchair for i in ids),
            needs_warmth=any(guests[i].needsWarmth for i in ids),
            locked_table=next(iter(locked)) if len(locked) == 1 else None,
            prefers=sum(guests[i].prefersWarmth and not guests[i].needsWarmth for i in ids),
        )
        out[gid].lock_conflict = len(locked) > 1 or None in locked
    return out


def eligible_tables(state: EventState, g: GroupInfo) -> list[str]:
    """Static filter: warmth requirement, total capacity and wheelchair places."""
    out = []
    for t in state.tables:
        if g.needs_warmth and t.warmth != "warm":
            continue
        if len(g.members) > t.capacity or g.wheelchair > t.wheelchairSpaces:
            continue
        out.append(t.id)
    return out


def move_cost(state: EventState, g: GroupInfo, table: str) -> int:
    return sum(1 for i in g.members if i in state.assignments and state.assignments[i] != table)


def solve(state: EventState, time_limit: float = 5.0, workers: int = 4) -> SolveResult:
    started = time.perf_counter()
    deadline = started + time_limit
    groups = build_groups(state)
    tables = state.table_map()

    if any(g.lock_conflict for g in groups.values()):
        return SolveResult("MODEL_INVALID", note="A group has locked members at different tables.")

    # Fixed groups consume capacity up front and get no variables.
    free = {t.id: t.capacity for t in state.tables}
    wc_free = {t.id: t.wheelchairSpaces for t in state.tables}
    fixed: dict[str, str] = {}
    for g in groups.values():
        if g.locked_table is None:
            continue
        t = tables.get(g.locked_table)
        if t is None:
            return SolveResult("MODEL_INVALID", note=f"Group {g.id} is locked to an unknown table.")
        if g.needs_warmth and t.warmth != "warm":
            return SolveResult("INFEASIBLE", seconds=time.perf_counter() - started,
                               note=f"Group {g.id} is locked to {t.id}, which is not warm.")
        fixed[g.id] = t.id
        free[t.id] -= len(g.members)
        wc_free[t.id] -= g.wheelchair
    if any(v < 0 for v in free.values()) or any(v < 0 for v in wc_free.values()):
        return SolveResult("INFEASIBLE", seconds=time.perf_counter() - started,
                           note="Locked guests already exceed a table's places.")

    movable = [g for g in groups.values() if g.id not in fixed]
    # Imported charts can have one promised seat in a party that is spread
    # over multiple tables. The others must move to the promised table.
    fixed_moves = sum(move_cost(state, groups[gid], tid) for gid, tid in fixed.items())
    options_for: dict[str, list[str]] = {}
    for g in movable:
        options = [t for t in eligible_tables(state, g) if free[t] >= len(g.members)
                   and wc_free[t] >= g.wheelchair]
        if not options:
            return SolveResult("INFEASIBLE", seconds=time.perf_counter() - started,
                               note=f"Group {g.id} has no eligible table.")
        options_for[g.id] = options

    guests = state.guest_map()
    confirmed = state.confirmed_set()
    for pair in state.separatePairs:
        if len(pair) == 2 and all(p in confirmed for p in pair):
            ga, gb = guests[pair[0]].groupId, guests[pair[1]].groupId
            if ga == gb:
                return SolveResult("MODEL_INVALID", note=f"Separation inside group {ga}.")
            fa, fb = fixed.get(ga), fixed.get(gb)
            if fa and fb and fa == fb:
                return SolveResult("INFEASIBLE", seconds=time.perf_counter() - started,
                                   note=f"Locked groups {ga} and {gb} must sit apart but share {fa}.")

    def build(allowed: dict[str, list[str]]):
        """The CP-SAT model over the given table options for each movable group."""
        model = cp_model.CpModel()
        x: dict[tuple[str, str], cp_model.IntVar] = {}
        for g in movable:
            for t in allowed[g.id]:
                x[g.id, t] = model.NewBoolVar(f"x[{g.id},{t}]")
            model.AddExactlyOne(x[g.id, t] for t in allowed[g.id])
        by_table: dict[str, list[tuple[GroupInfo, cp_model.IntVar]]] = defaultdict(list)
        for (gid, t), var in x.items():
            by_table[t].append((groups[gid], var))
        for t, items in by_table.items():
            model.Add(sum(len(g.members) * v for g, v in items) <= free[t])
            if any(g.wheelchair for g, _ in items):
                model.Add(sum(g.wheelchair * v for g, v in items) <= wc_free[t])
        # Separation rules between groups.
        for pair in state.separatePairs:
            if len(pair) != 2 or not all(p in confirmed for p in pair):
                continue
            ga, gb = guests[pair[0]].groupId, guests[pair[1]].groupId
            fa, fb = fixed.get(ga), fixed.get(gb)
            if fa and fb:
                continue
            if fa or fb:
                table, other = (fa, gb) if fa else (fb, ga)
                if (other, table) in x:
                    model.Add(x[other, table] == 0)
                continue
            for t in tables:
                if (ga, t) in x and (gb, t) in x:
                    model.Add(x[ga, t] + x[gb, t] <= 1)
        expr = fixed_moves + sum(move_cost(state, groups[gid], t) * v for (gid, t), v in x.items())
        model.Minimize(expr)
        return model, x, expr

    model, x, moves_expr = build(options_for)

    # Large weddings: find a first plan in a small neighbourhood (stay put, or use a table
    # that already has a gap), then give it to the full search as a complete starting point.
    # The final answer and any proof still come from the full model.
    warm_start = None
    chosen: dict[str, str] = {}
    if len(x) > 2000 and state.assignments and time.perf_counter() < deadline:
        gaps = {t.id for t in state.tables
                if sum(1 for tid in state.assignments.values() if tid == t.id) < t.capacity}
        small = {}
        for g in movable:
            current = state.assignments.get(g.members[0])
            keep = [t for t in options_for[g.id] if t == current or t in gaps]
            small[g.id] = keep or options_for[g.id]
        m2, x2, _ = build(small)
        s2 = cp_model.CpSolver()
        s2.parameters.max_time_in_seconds = max(0.0, min(1.0, time_limit / 4, deadline - time.perf_counter()))
        s2.parameters.num_search_workers = workers
        s2.parameters.random_seed = 7
        if s2.Solve(m2) in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            chosen.update({gid: t for (gid, t), v in x2.items() if s2.Value(v)})
            for (gid, t), v in x.items():
                model.AddHint(v, chosen.get(gid) == t)
            warm_start = int(round(s2.ObjectiveValue()))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(0.0, deadline - time.perf_counter())
    solver.parameters.num_search_workers = workers
    solver.parameters.random_seed = 7
    code = solver.Solve(model)
    status = STATUS.get(code, "UNKNOWN")
    possible = len(movable) * len(state.tables)
    stats = {
        "groups": len(groups),
        "lockedGroups": len(fixed),
        "movableGroups": len(movable),
        "movableGuests": sum(len(g.members) for g in movable),
        "tables": len(state.tables),
        "decisions": len(x),
        "ruledOut": possible - len(x),
        "constraints": len(model.Proto().constraints),
        "lowerBound": int(round(solver.BestObjectiveBound())) if status in ("OPTIMAL", "FEASIBLE") else None,
        "workers": workers,
        "warmStart": warm_start,
    }
    use_warm = status == "UNKNOWN" and warm_start is not None or (
        status == "FEASIBLE" and warm_start is not None and warm_start < solver.ObjectiveValue())
    if use_warm:
        # The full search ran out of time; the neighbourhood plan is still a valid plan for
        # the full problem. It is reported as FEASIBLE, never as proven.
        bound = solver.BestObjectiveBound()
        stats["lowerBound"] = int(bound) if bound == bound and bound > 0 else None
        stats["usedWarmStart"] = True
        out = {}
        for gid, t in fixed.items():
            for m in groups[gid].members:
                out[m] = t
        for gid, t in chosen.items():
            for m in groups[gid].members:
                out[m] = t
        res = SolveResult("FEASIBLE", out, moves=warm_start, stats=stats)
        res.unmet_preferences = sum(1 for g in groups.values() for m in g.members
                                    if guests[m].prefersWarmth and not guests[m].needsWarmth
                                    and tables[out[m]].warmth != "warm")
        res.seconds = time.perf_counter() - started
        return res
    if status not in ("OPTIMAL", "FEASIBLE"):
        return SolveResult(status, seconds=time.perf_counter() - started, stats=stats)

    def read_solution(s: cp_model.CpSolver) -> dict[str, str]:
        out = {}
        for gid, t in fixed.items():
            for m in groups[gid].members:
                out[m] = t
        for (gid, t), v in x.items():
            if s.Value(v):
                for m in groups[gid].members:
                    out[m] = t
        return out

    best_moves = int(round(solver.ObjectiveValue()))
    assignments = read_solution(solver)
    result = SolveResult(status, assignments, moves=best_moves, stats=stats)

    def unmet_for(assign: dict[str, str]) -> int:
        return sum(1 for g in groups.values() for m in g.members
                   if guests[m].prefersWarmth and not guests[m].needsWarmth
                   and tables[assign[m]].warmth != "warm")

    result.unmet_preferences = unmet_for(assignments)

    if status == "OPTIMAL" and deadline - time.perf_counter() > 0.05:
        model.Add(moves_expr == best_moves)
        model.ClearObjective()
        unmet = sum(g.prefers * v for (gid, t), v in x.items()
                    for g in [groups[gid]] if tables[t].warmth != "warm")
        model.Minimize(unmet)
        # CP-SAT rejects duplicate hints. Replace the neighbourhood hint
        # with the best full assignment before optimising comfort.
        model.ClearHints()
        for (gid, t), v in x.items():
            model.AddHint(v, assignments[groups[gid].members[0]] == t)
        s2 = cp_model.CpSolver()
        s2.parameters.max_time_in_seconds = max(0.0, deadline - time.perf_counter())
        s2.parameters.num_search_workers = workers
        s2.parameters.random_seed = 7
        c2 = s2.Solve(model)
        result.comfort_status = STATUS.get(c2, "UNKNOWN")
        if c2 in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            candidate = read_solution(s2)
            if unmet_for(candidate) <= result.unmet_preferences:
                result.assignments = candidate
                result.unmet_preferences = unmet_for(candidate)
    result.seconds = time.perf_counter() - started
    return result
