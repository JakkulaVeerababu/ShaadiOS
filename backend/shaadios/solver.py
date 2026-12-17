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
        if len(locked) > 1 or None in locked:
            out[gid].locked_table = "__CONFLICT__"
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
    groups = build_groups(state)
    tables = state.table_map()

    if any(g.locked_table == "__CONFLICT__" for g in groups.values()):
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

    model = cp_model.CpModel()
    x: dict[tuple[str, str], cp_model.IntVar] = {}
    movable = [g for g in groups.values() if g.id not in fixed]
    for g in movable:
        options = [t for t in eligible_tables(state, g) if free[t] >= len(g.members)
                   and wc_free[t] >= g.wheelchair]
        if not options:
            return SolveResult("INFEASIBLE", seconds=time.perf_counter() - started,
                               note=f"Group {g.id} has no eligible table.")
        for t in options:
            x[g.id, t] = model.NewBoolVar(f"x[{g.id},{t}]")
        model.AddExactlyOne(x[g.id, t] for t in options)

    by_table: dict[str, list[tuple[GroupInfo, cp_model.IntVar]]] = defaultdict(list)
    for (gid, t), var in x.items():
        by_table[t].append((groups[gid], var))
    for t, items in by_table.items():
        model.Add(sum(len(g.members) * v for g, v in items) <= free[t])
        if any(g.wheelchair for g, _ in items):
            model.Add(sum(g.wheelchair * v for g, v in items) <= wc_free[t])

    # Separation rules between groups.
    guests = state.guest_map()
    confirmed = state.confirmed_set()
    for pair in state.separatePairs:
        if len(pair) != 2 or not all(p in confirmed for p in pair):
            continue
        ga, gb = guests[pair[0]].groupId, guests[pair[1]].groupId
        if ga == gb:
            return SolveResult("MODEL_INVALID", note=f"Separation inside group {ga}.")
        fa, fb = fixed.get(ga), fixed.get(gb)
        if fa and fb:
            if fa == fb:
                return SolveResult("INFEASIBLE", seconds=time.perf_counter() - started,
                                   note=f"Locked groups {ga} and {gb} must sit apart but share {fa}.")
            continue
        if fa or fb:
            table, other = (fa, gb) if fa else (fb, ga)
            if (other, table) in x:
                model.Add(x[other, table] == 0)
            continue
        for t in tables:
            if (ga, t) in x and (gb, t) in x:
                model.Add(x[ga, t] + x[gb, t] <= 1)

    moves_expr = sum(move_cost(state, groups[gid], t) * v for (gid, t), v in x.items())
    model.Minimize(moves_expr)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.num_search_workers = workers
    solver.parameters.random_seed = 7
    code = solver.Solve(model)
    status = STATUS.get(code, "UNKNOWN")
    possible = sum(1 for g in movable for t in state.tables)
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
    }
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

    remaining = time_limit - (time.perf_counter() - started)
    if status == "OPTIMAL" and remaining > 0.05:
        model.Add(moves_expr == best_moves)
        model.ClearObjective()
        unmet = sum(g.prefers * v for (gid, t), v in x.items()
                    for g in [groups[gid]] if tables[t].warmth != "warm")
        model.Minimize(unmet)
        for (gid, t), v in x.items():
            model.AddHint(v, assignments[groups[gid].members[0]] == t)
        s2 = cp_model.CpSolver()
        s2.parameters.max_time_in_seconds = remaining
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
