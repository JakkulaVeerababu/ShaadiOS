"""CSV import: exact round trip for the sample, and problems reported by file, row and column."""

import json
from pathlib import Path

from shaadios import service
from shaadios.api import lambda_handler
from shaadios.csv_import import export, parse

ROOT = Path(__file__).resolve().parent.parent
TABLES = "id,capacity,wheelchairSpaces,warmth,x,y\nT01,10,1,warm,0,0\nT02,8,0,sheltered,1,0\n"
GUESTS = ("id,label,groupId,groupName,table,locked,needsWarmth,needsWheelchair,prefersWarmth,separateFrom\n"
          "G1,Dadi,DADI,Dadi and companion,T01,yes,yes,no,no,\n"
          "G2,Suresh,DADI,,T01,yes,no,no,no,\n"
          "G3,Asha,LATE,Late family,,no,no,yes,yes,G1\n")


def test_sample_round_trips_exactly():
    event = json.loads((ROOT / "examples" / "wedding-400.json").read_text(encoding="utf-8"))
    result = parse(*export(event), event_id=event["eventId"], name=event["name"])
    assert result["ok"], result["problems"][:3]
    for key in ("tables", "guests", "separatePairs", "lateGuestIds", "groupNames"):
        assert result["event"][key] == event[key]


def test_small_valid_sheet():
    r = parse(TABLES, GUESTS, event_id="small")
    assert r["ok"]
    ev = r["event"]
    assert ev["lateGuestIds"] == ["G3"] and ev["separatePairs"] == [["G3", "G1"]]
    assert ev["groupNames"] == {"DADI": "Dadi and companion", "LATE": "Late family"}


def where(r):
    return {(p["file"], p["row"], p["column"]) for p in r["problems"]}


def test_row_level_problems():
    tables = TABLES + "T02,10,0,warm,2,0\nT03,ten,0,warm,3,0\nT04,6,9,cosy,4,0\n"
    guests = GUESTS + "G1,Dup,X,,,no,no,no,no,\nG5,Ravi,R,,T99,maybe,no,no,no,\nG6,Mina,M,,,yes,no,no,no,G42\n"
    r = parse(tables, guests, event_id="bad")
    assert not r["ok"] and r["event"] is None
    found = where(r)
    assert ("tables.csv", 4, "id") in found          # duplicate T02
    assert ("tables.csv", 5, "capacity") in found    # "ten"
    assert ("tables.csv", 6, "warmth") in found      # "cosy"
    assert ("guests.csv", 5, "id") in found          # duplicate G1
    assert ("guests.csv", 6, "table") in found       # unknown T99
    assert ("guests.csv", 6, "locked") in found      # "maybe"
    assert ("guests.csv", 7, "locked") in found      # locked without a table
    assert ("guests.csv", 7, "separateFrom") in found
    assert all(p["fix"] for p in r["problems"])


def test_missing_columns_named():
    r = parse("id,capacity\nT01,10\n", GUESTS, event_id="x")
    assert ("tables.csv", 1, None) in where(r)
    assert "warmth" in r["problems"][0]["message"]


def test_whole_file_rules_still_apply():
    # A required separation inside one group is contradictory.
    guests = GUESTS.replace("G3,Asha,LATE,Late family,,no,no,yes,yes,G1", "G3,Asha,DADI,,T01,no,no,yes,yes,G1")
    r = parse(TABLES, guests, event_id="x")
    assert not r["ok"]


def test_check_route_never_writes(store, event_file):
    service.seed(event_file)
    before = store.get(event_file["eventId"]) if hasattr(store, "get") else None
    res = lambda_handler({"httpMethod": "POST", "path": "/events/winter-wedding-demo/imports/check",
                          "body": json.dumps({"tablesCsv": TABLES, "guestsCsv": GUESTS})})
    body = json.loads(res["body"])
    assert res["statusCode"] == 200 and body["ok"] and body["saved"] is False
    assert body["summary"] == {"tables": 2, "places": 18, "guests": 3, "groups": 2, "seated": 2,
                               "waiting": 1, "separations": 1}
    code_ev = lambda_handler({"httpMethod": "GET", "path": "/events/winter-wedding-demo"})
    assert json.loads(code_ev["body"])["revision"] == 1
    if before is not None:
        assert store.get(event_file["eventId"]) == before
