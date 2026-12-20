"""Data contract: the imported wedding file, runtime state and API commands."""

from __future__ import annotations

from collections import Counter, defaultdict
from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field

Warmth = Literal["warm", "sheltered", "draughty"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Table(Strict):
    id: str = Field(min_length=1, max_length=32)
    capacity: int
    wheelchairSpaces: int = 0
    warmth: Warmth
    x: int = 0
    y: int = 0


class Guest(Strict):
    id: str = Field(min_length=1, max_length=32)
    label: str = Field(min_length=1, max_length=120)
    groupId: str = Field(min_length=1, max_length=64)
    initialTable: Optional[str] = None
    locked: bool = False
    needsWarmth: bool = False
    needsWheelchair: bool = False
    prefersWarmth: bool = False


class EventFile(Strict):
    """The import format, e.g. examples/wedding-400.json."""

    eventId: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    name: str = ""
    revision: int = 1
    tables: list[Table]
    guests: list[Guest]
    separatePairs: list[list[str]] = []
    lateGuestIds: list[str] = []
    groupNames: dict[str, str] = {}


class EventState(Strict):
    """What is stored for one wedding. ``assignments`` is the approved chart."""

    eventId: str
    name: str = ""
    revision: int
    tables: list[Table]
    guests: list[Guest]
    separatePairs: list[list[str]]
    confirmedIds: list[str]
    assignments: dict[str, str]
    lastApprovalId: Optional[str] = None
    approvedRevision: Optional[int] = None
    handoff: list[dict] = []
    # Usher progress is versioned separately so a tick never invalidates a seating proposal.
    progressVersion: int = 0
    directionsRevised: bool = False
    groupNames: dict[str, str] = {}
    history: list[dict] = []

    # Convenience lookups (not stored).
    def table_map(self) -> dict[str, Table]:
        return {t.id: t for t in self.tables}

    def guest_map(self) -> dict[str, Guest]:
        return {g.id: g for g in self.guests}

    def confirmed_set(self) -> set[str]:
        return set(self.confirmedIds)

    def waiting_ids(self) -> list[str]:
        return [gid for gid in self.confirmedIds if gid not in self.assignments]


def split_group_ids(state: EventState, group_id: str, count: int) -> list[str]:
    """Allocate the same collision-free IDs for a trial split and the saved edit."""
    taken = {g.groupId for g in state.guests} | set(state.groupNames)
    result = []
    number = 0
    while len(result) < count:
        number += 1
        suffix = f"-{number}"
        candidate = group_id[:64 - len(suffix)] + suffix
        if candidate not in taken:
            result.append(candidate)
            taken.add(candidate)
    return result


# ---------------------------------------------------------------- commands


class ConfirmGroup(Strict):
    type: Literal["confirmGroup"]
    groupId: str


class LockGroup(Strict):
    type: Literal["lockGroup"]
    groupId: str


class UnlockGroup(Strict):
    type: Literal["unlockGroup"]
    groupId: str


class SplitGroup(Strict):
    type: Literal["splitGroup"]
    groupId: str
    parts: list[list[str]]
    consentConfirmed: bool = False


class CancelGroup(Strict):
    """Attendance withdrawn: the party leaves the confirmed list and frees its places."""
    type: Literal["cancelGroup"]
    groupId: str


class UpdateTable(Strict):
    """The venue team reports a change, e.g. a heater failing or a table becoming unusable."""
    type: Literal["updateTable"]
    tableId: str
    warmth: Optional[Warmth] = None
    capacity: Optional[int] = Field(default=None, ge=0, le=30)
    wheelchairSpaces: Optional[int] = Field(default=None, ge=0, le=30)


class UpdateGuest(Strict):
    """A practical need volunteered by the family, or a corrected name. No reasons are stored."""
    type: Literal["updateGuest"]
    guestId: str
    label: Optional[str] = Field(default=None, min_length=1, max_length=120)
    needsWarmth: Optional[bool] = None
    needsWheelchair: Optional[bool] = None
    prefersWarmth: Optional[bool] = None


class AddGuest(Strict):
    """A confirmed walk-in: joins an existing party or forms a new one, and waits for a table."""
    type: Literal["addGuest"]
    label: str = Field(min_length=1, max_length=120)
    groupId: Optional[str] = Field(default=None, max_length=64)
    newGroupName: Optional[str] = Field(default=None, min_length=1, max_length=60)
    needsWarmth: bool = False
    needsWheelchair: bool = False
    prefersWarmth: bool = False


class AddSeparation(Strict):
    type: Literal["addSeparation"]
    guestIds: list[str] = Field(min_length=2, max_length=2)


class RemoveSeparation(Strict):
    type: Literal["removeSeparation"]
    guestIds: list[str] = Field(min_length=2, max_length=2)


Command = Annotated[
    Union[ConfirmGroup, LockGroup, UnlockGroup, SplitGroup, CancelGroup, UpdateTable,
          UpdateGuest, AddGuest, AddSeparation, RemoveSeparation],
    Field(discriminator="type"),
]


class PatchRequest(Strict):
    baseRevision: int
    command: Command


class ManualMove(Strict):
    groupId: str = Field(min_length=1, max_length=64)
    tableId: str = Field(min_length=1, max_length=32)
    swapGroupId: Optional[str] = Field(default=None, min_length=1, max_length=64)


class ProposalRequest(Strict):
    baseRevision: int
    timeLimitSeconds: float = Field(default=5.0, gt=0, le=30)
    manual: Optional[ManualMove] = None


class ApprovalRequest(Strict):
    baseRevision: int
    proposalId: str = Field(min_length=1, max_length=64)


class HandoffRequest(Strict):
    baseRevision: int = Field(strict=True, ge=1)
    progressVersion: int = Field(strict=True, ge=0)
    order: int = Field(strict=True, ge=1)
    status: Literal["pending", "acknowledged", "done"]


# ---------------------------------------------------------------- input checks


def issue(record: str, message: str, fix: str) -> dict:
    return {"record": record, "message": message, "fix": fix}


def check_event_file(ev: EventFile) -> list[dict]:
    """Reject inputs the solver should never see. Returns a list of issues."""
    issues: list[dict] = []
    table_ids = [t.id for t in ev.tables]
    for tid, n in Counter(table_ids).items():
        if n > 1:
            issues.append(issue(f"table {tid}", "Duplicate table ID.", "Give each table a unique ID."))
    for t in ev.tables:
        if t.capacity < 1:
            issues.append(issue(f"table {t.id}", "Capacity must be at least 1.", "Enter the usable places."))
        if not 0 <= t.wheelchairSpaces <= max(t.capacity, 0):
            issues.append(issue(f"table {t.id}", "Wheelchair places must be between 0 and capacity.",
                                "Wheelchair places are counted inside capacity."))
    guest_ids = [g.id for g in ev.guests]
    for gid, n in Counter(guest_ids).items():
        if n > 1:
            issues.append(issue(f"guest {gid}", "Duplicate guest ID.", "Give each guest a unique ID."))
    tables = set(table_ids)
    guests = {g.id: g for g in ev.guests}
    late = set(ev.lateGuestIds)
    for g in ev.guests:
        if g.initialTable is not None and g.initialTable not in tables:
            issues.append(issue(f"guest {g.id}", f"Unknown table {g.initialTable}.",
                                "Use a table ID from the venue list."))
        if g.locked and g.initialTable is None:
            issues.append(issue(f"guest {g.id}", "Locked guest has no table.",
                                "Assign a table or remove the lock."))
        if g.id in late and g.initialTable is not None:
            issues.append(issue(f"guest {g.id}", "A late guest already has a table.",
                                "Clear initialTable for late arrivals."))
    known_groups = {g.groupId for g in ev.guests}
    for gid, label in ev.groupNames.items():
        if gid not in known_groups:
            issues.append(issue(f"groupNames {gid}", "Unknown group.", "Remove the name or fix the group ID."))
        elif not label.strip() or len(label) > 60:
            issues.append(issue(f"groupNames {gid}", "Name must be 1-60 characters.", "Shorten or fill in the name."))
    for gid in ev.lateGuestIds:
        if gid not in guests:
            issues.append(issue(f"lateGuestIds {gid}", "Unknown guest.", "Remove it or add the guest."))
    issues.extend(check_groups_and_pairs(ev.guests, ev.separatePairs, {
        g.id: g.initialTable for g in ev.guests if g.initialTable
    }))
    return issues


def check_groups_and_pairs(guests: list[Guest], pairs: list[list[str]],
                           assignments: dict[str, str]) -> list[dict]:
    issues: list[dict] = []
    gmap = {g.id: g for g in guests}
    locked_tables: dict[str, set[str]] = defaultdict(set)
    for g in guests:
        if g.locked:
            table = assignments.get(g.id)
            if table is None:
                issues.append(issue(f"guest {g.id}", "Locked guest has no table.",
                                    "Assign a table or remove the lock."))
            else:
                locked_tables[g.groupId].add(table)
    for group, tabs in locked_tables.items():
        if len(tabs) > 1:
            issues.append(issue(f"group {group}", f"Locked members sit at {', '.join(sorted(tabs))}.",
                                "Unlock some members or split the group with consent."))
    for i, pair in enumerate(pairs):
        if len(pair) != 2 or pair[0] == pair[1]:
            issues.append(issue(f"separatePairs[{i}]", "A separation needs two different guests.",
                                "List exactly two guest IDs."))
            continue
        a, b = pair
        if a not in gmap or b not in gmap:
            issues.append(issue(f"separatePairs[{i}]", "Unknown guest in separation.",
                                "Use guest IDs from the guest list."))
            continue
        if gmap[a].groupId == gmap[b].groupId:
            issues.append(issue(f"separatePairs[{i}]",
                                f"{a} and {b} must sit apart but share group {gmap[a].groupId}.",
                                "Remove the separation or split the group with consent."))
    return issues


def state_from_file(ev: EventFile) -> EventState:
    """Initial runtime state: everyone with a table is confirmed; late guests wait."""
    assigned = {g.id: g.initialTable for g in ev.guests if g.initialTable}
    confirmed = [g.id for g in ev.guests if g.initialTable]
    return EventState(
        eventId=ev.eventId,
        name=ev.name,
        revision=ev.revision,
        tables=ev.tables,
        guests=ev.guests,
        separatePairs=ev.separatePairs,
        groupNames=ev.groupNames,
        confirmedIds=confirmed,
        assignments=assigned,
    )
