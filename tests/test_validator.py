"""The independent checker must reject tampered proposals."""

from shaadios.model import EventFile, check_event_file
from shaadios.solver import solve
from shaadios.validator import check_assignment


def good(confirmed_state):
    return dict(solve(confirmed_state).assignments)


def kinds(state, cand):
    return {v["kind"] for v in check_assignment(state, cand)["violations"]}


def test_moved_locked_guest(confirmed_state):
    cand = good(confirmed_state)
    cand["G001"] = "T02"  # Dadi
    assert "brokenLock" in kinds(confirmed_state, cand)


def test_missing_person_and_unknown_ids(confirmed_state):
    cand = good(confirmed_state)
    del cand["G393"]
    cand["G999"] = "T01"
    cand["G394"] = "T99"
    assert {"missingGuest", "unknownGuest", "unknownTable"} <= kinds(confirmed_state, cand)


def test_capacity_access_and_warmth(confirmed_state):
    cand = good(confirmed_state)
    cand["G393"] = "T03"  # Nani needs warmth + wheelchair; also splits LATE
    k = kinds(confirmed_state, cand)
    assert {"warmth", "wheelchair", "capacity", "splitGroup"} <= k


def test_broken_separation(confirmed_state):
    a, b = confirmed_state.separatePairs[0]
    s = confirmed_state
    for g in s.guests:
        if g.id in (a, b):
            g.locked = False
            g.groupId = f"SOLO-{g.id}"
    cand = good(s)
    cand[b] = cand[a]
    assert "separation" in kinds(s, cand)


def test_import_rejects_bad_references(event_file):
    event_file["guests"][0]["initialTable"] = "T77"
    event_file["guests"][1]["id"] = event_file["guests"][2]["id"]
    event_file["separatePairs"].append(["G003", "G004"])  # same group (COUSINS)
    issues = check_event_file(EventFile.model_validate(event_file))
    text = " ".join(i["message"] for i in issues)
    assert "Unknown table T77" in text and "Duplicate guest ID" in text and "share group" in text


def test_group_names_display_and_validation(event_file):
    from shaadios.model import EventFile, check_event_file
    from shaadios.moves import group_name
    example = EventFile.model_validate(event_file)
    names = example.groupNames
    assert group_name("LATE", names) == "Sharma family"
    assert group_name("COUSINS-2", names) == "Cousins, part 2"
    assert group_name("T02-KAPOOR", names) == "T02 Kapoor"
    bad = example.model_copy(update={"groupNames": {**names, "NOPE": "Ghosts"}})
    assert any(i["record"] == "groupNames NOPE" for i in check_event_file(bad))
