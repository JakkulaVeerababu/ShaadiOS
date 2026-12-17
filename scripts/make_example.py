"""Generate the fictional 400-place wedding used by every test and the demo.

Run:  python scripts/make_example.py
Writes examples/wedding-400.json deterministically. All names are invented.
"""

from __future__ import annotations

import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "examples" / "wedding-400.json"

FIRST = [
    "Aarav", "Anaya", "Bhavna", "Chirag", "Deepa", "Eshan", "Farah", "Gautam",
    "Hema", "Ishaan", "Jaya", "Kabir", "Lata", "Manav", "Nisha", "Omkar",
    "Pooja", "Rohan", "Sanya", "Tarun", "Uma", "Varun", "Waqar", "Yamini",
    "Zoya", "Arjun", "Divya", "Kiran", "Meera", "Neel", "Priya", "Rahul",
    "Sneha", "Vikram", "Asha", "Dev", "Gita", "Harsh", "Isha", "Lakshmi",
]
FAMILY = [
    "Agarwal", "Bose", "Chopra", "Desai", "Gill", "Iyer", "Joshi", "Kapoor",
    "Menon", "Nair", "Pillai", "Rao", "Saxena", "Thakur", "Verma", "Walia",
]

# Group sizes used to fill the full tables T04-T40 (each list sums to 10).
FILL_PATTERNS = [[4, 3, 2, 1], [5, 5], [6, 4], [3, 3, 2, 2], [4, 4, 2], [2, 2, 2, 2, 2]]

WARM = {"T01", "T02", "T08", "T09"}          # near the heaters
SHELTERED = {f"T{n:02d}" for n in range(3, 25)} - WARM
WHEELCHAIR = {"T01": 1, "T05": 1, "T12": 1, "T20": 1, "T33": 1}


def table_id(n: int) -> str:
    return f"T{n:02d}"


def main() -> None:
    rng = random.Random(2026)
    tables = []
    for n in range(1, 41):
        tid = table_id(n)
        warmth = "warm" if tid in WARM else "sheltered" if tid in SHELTERED else "draughty"
        tables.append({
            "id": tid,
            "capacity": 10,
            "wheelchairSpaces": WHEELCHAIR.get(tid, 0),
            "warmth": warmth,
            "x": (n - 1) % 8,
            "y": (n - 1) // 8,
        })

    guests: list[dict] = []
    counter = 0

    def add(label: str, group: str, table: str | None, *, locked: bool, **needs) -> str:
        nonlocal counter
        counter += 1
        gid = f"G{counter:03d}"
        guests.append({
            "id": gid,
            "label": label,
            "groupId": group,
            "initialTable": table,
            "locked": locked,
            "needsWarmth": needs.get("needsWarmth", False),
            "needsWheelchair": needs.get("needsWheelchair", False),
            "prefersWarmth": needs.get("prefersWarmth", False),
        })
        return gid

    def name(surname: str) -> str:
        return f"{rng.choice(FIRST)} {surname}"

    # T01: Dadi and her companion are settled and promised the heater.
    add("Dadi (Kamala Mehra)", "DADI", "T01", locked=True, needsWarmth=True)
    add("Suresh Mehra (companion)", "DADI", "T01", locked=True)
    for label in ["Riya Mehra", "Kunal Mehra", "Tara Mehra", "Advait Mehra"]:
        add(label, "COUSINS", "T01", locked=False)

    # T02: six settled guests and two friends who have not sat down yet.
    for _ in range(4):
        add(name("Kapoor"), "T02-KAPOOR", "T02", locked=True)
    for _ in range(2):
        add(name("Iyer"), "T02-IYER", "T02", locked=True)
    add("Nikhil (college friend)", "FRIENDS", "T02", locked=False)
    add("Sameer (college friend)", "FRIENDS", "T02", locked=False)

    # T03: eight settled guests.
    for _ in range(4):
        add(name("Desai"), "T03-DESAI", "T03", locked=True)
    for _ in range(4):
        add(name("Rao"), "T03-RAO", "T03", locked=True)

    # T04-T40: 370 settled guests, every table full.
    separate: list[str] = []
    for n in range(4, 41):
        tid = table_id(n)
        pattern = FILL_PATTERNS[n % len(FILL_PATTERNS)]
        for gi, size in enumerate(pattern):
            surname = FAMILY[(n * 3 + gi) % len(FAMILY)]
            group = f"{tid}-{surname.upper()}-{gi + 1}"
            for k in range(size):
                needs = {}
                if tid in WHEELCHAIR and gi == 0 and k == 0:
                    needs["needsWheelchair"] = True
                if tid in WARM and gi == 0 and k == 0:
                    needs["prefersWarmth"] = True
                gid = add(name(surname), group, tid, locked=True, **needs)
                if (tid, gi, k) in {("T10", 0, 0), ("T11", 0, 0)}:
                    separate.append(gid)

    # The late family of eight: one member needs both warmth and wheelchair space.
    late_ids = [
        add("Nani (Savitri Sharma)", "LATE", None, locked=False,
            needsWarmth=True, needsWheelchair=True),
    ]
    for label in ["Rajesh Sharma", "Anita Sharma", "Kavya Sharma", "Ved Sharma",
                  "Mohan Sharma", "Leela Sharma", "Ira Sharma"]:
        late_ids.append(add(label, "LATE", None, locked=False, prefersWarmth=True))

    event = {
        "eventId": "winter-wedding-demo",
        "name": "Winter reception, fictional demo wedding",
        "revision": 1,
        "tables": tables,
        "guests": guests,
        "separatePairs": [separate],
        "lateGuestIds": late_ids,
        "groupNames": {
            "DADI": "Dadi and companion",
            "COUSINS": "Cousins",
            "FRIENDS": "College friends",
            "LATE": "Sharma family",
        },
    }

    assert len(guests) == 400, len(guests)
    assert sum(1 for g in guests if g["initialTable"]) == 392
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(event, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(guests)} guests, {len(tables)} tables")


if __name__ == "__main__":
    main()
