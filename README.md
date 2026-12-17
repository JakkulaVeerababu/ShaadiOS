# ShaadiOS

**Repair a seating plan after a late RSVP.** Built for [Winter Hacks 2026](https://www.wemakedevs.org/aws/winter).

Dinner is about to start. A family of eight has just confirmed, and one of them
needs both warmth and a wheelchair place. The only suitable table is near the
heaters, where Dadi is already seated and promised her place. ShaadiOS finds the
smallest set of moves that seats everyone, shows each move before anyone is
redirected, and lets the organiser approve it. The organiser makes the final decision.

All guest data in this repository is fictional.

![ShaadiOS proposing six moves to seat a late family of eight](docs/screenshots/03-six-moves.png)

## For judges: the story in one minute

1. **Six moves, proven fewest.** A family of 8 arrives; 8 places are free but scattered.
   The solver seats them with 6 existing guests moving and proves no plan moves fewer.
2. **A second organiser can't be overwritten.** A lock saved in another tab makes the old
   plan stale; approval is refused with HTTP 409 by a DynamoDB conditional write.
3. **"Impossible" comes with a reason and a tested way out.** With the friends locked, the app
   explains the clash at T01 and offers "Can Cousins sit in pairs?" only after a trial
   solve on a copy succeeds. With consent: 4 moves.
4. **Every plan is checked twice.** A separate validator recounts all 400 guests before a
   proposal gets an ID and again at approval.
5. **Runs on AWS tooling, locally, for ₹0.** Python Lambda in a SAM container, DynamoDB Local,
   OR-Tools CP-SAT. Run record: [`docs/evidence/sam-local-2026-12-17.md`](docs/evidence/sam-local-2026-12-17.md).

## How it fits together

```mermaid
flowchart LR
  subgraph Browser["React + TypeScript (Vite)"]
    UI["Floor plan, table list,<br/>proposal review, usher view"]
  end
  subgraph SAM["sam local start-api (Docker)"]
    H["Lambda handler<br/>Pydantic request checks"]
    S["CP-SAT solver<br/>1. fewest moves<br/>2. warmth wishes"]
    V["Independent validator"]
    E["Conflict explainer<br/>+ tested remedies"]
  end
  DB[("DynamoDB Local<br/>EVENT#id / STATE<br/>EVENT#id / PROPOSAL#id")]
  UI -- "baseRevision" --> H
  H --> S --> V
  H --> E
  H -- "conditional write:<br/>revision = expected" --> DB
  DB -- "409 if stale" --> H
```

## What works

| Step | Behaviour |
|---|---|
| Load | 40 tables × 10 places, 392 seated guests (386 locked), a late family of 8 pending. Searchable guest list, venue map and an equivalent table list. |
| Confirm | The late family is confirmed as one party (revision 1 → 2, 8 waiting). |
| Find a plan | CP-SAT minimises existing guests who move, then unmet optional warmth. Result: **6 moves, 386 unchanged**, proven fewest. Friends T02→T03, cousins T01→T02, family seated at T01. |
| Check | An independent validator re-checks every guest before a proposal gets an ID, and again at approval. |
| Stale save | If another organiser saves a change (e.g. locks the friends) the old proposal is rejected with HTTP 409 by a revision-conditional write. The new lock survives. |
| Conflict | With the friends locked, no plan exists. The app says why ("T01 is the only table with room for … 12 people for 8 places") and offers a remedy it has already tested on a copy: "Can the cousins sit in pairs?" |
| Consent | Splitting a group requires an explicit consent tick. Then: **4 moves, 388 unchanged**. |
| Handoff | The usher view shows only approved destinations in a workable order. No drafts, rules or needs. |
| Cancellation | "Cancel attendance…" (with confirmation) frees the party's places in the approved chart; the same repair flow then uses them. With the late family confirmed and the college friends cancelled: **4 moves instead of 6**. |
| Venue change | Open a table and record what the venue team reports (heater failed, fewer places, table unusable). The chart is kept, affected guests are flagged on a banner and the map, and settled guests move only through an approved plan. T01's heater failing: "Dadi and companion are promised T01, which is no longer warm" plus a tested option to release that promise (2 moves to warm T02). |
| CSV import | `scripts/import_csv.py tables.csv guests.csv` builds an event file; the app's "Check a guest list" panel checks sheets without saving. Problems are listed by file, row and column with a fix. Sample sheets in `examples/csv/` round-trip exactly to the demo wedding. |
| Solver evidence | Each proposal opens a "How we know this is right" panel: how the search was narrowed (131 parties, 128 fixed by promises, 114 table options ruled out, 6 real choices), the proven lower bound from CP-SAT, and the seven rules the independent checker verified with counts. |
| Live awareness | Every open tab checks for newer revisions every 4 seconds. When another organiser saves, a banner names the change ("Locked College friends at T02.") and says the open proposal can no longer be approved. The server still enforces this with HTTP 409. |
| Activity history | Each saved revision adds one short line (confirm, lock, split, cancel, venue change, approval), newest first, capped at 40 entries. Lines say what changed, never anyone's needs. |
| Usher languages | The usher sheet switches between English, हिन्दी and తెలుగు, remembered on that device. Names and table numbers are never translated. The translations have not been reviewed by a native speaker on the team yet. |
| Guest and rule editing | Edit a guest's needs (requires warmth, requires a wheelchair place, prefers warmth), add a walk-in to a party or as a new party, and add or remove a sit-apart rule. No reason is stored. A new need on a seated guest flags their table and goes through the same repair: explanation, tested release, plan, approval. |
| Checked against the design document | `examples/reference/` holds the dataset and expected results written before any code. `tests/test_reference_dataset.py` reproduces all four scenarios, including the number of distinct best plans (1, 2, 0, 2), counted by brute force with the independent validator only. |
| Chart from scratch | A test seats all 400 guests from an empty chart with every rule met, so the same engine also plans a first seating. |
| Landing page | A first visit opens a one-screen introduction with the example drawn and animated; "About" brings it back. `#plan` or `?event=` in the address goes straight to the planner, which is how the recording should start. |
| Larger weddings | Generated 500- and 1,000-place weddings are benchmarked. For large models a quick first plan (parties stay put or use tables that already have gaps) seeds the full search, so the app always has a checked plan to show within the time limit. |

## Run it locally

Requirements: Python 3.12, Node 20+. Docker and AWS SAM CLI for the AWS path.

```powershell
pip install -r backend/requirements-dev.txt
python scripts/seed.py --reset
cd backend; python -m shaadios.devserver --port 3000
```

In a second terminal:

```powershell
cd web; npm install; npm run dev
```

Open http://localhost:5173. The usher view (with a printable sheet) is at http://localhost:5173/#usher.
The footer shows which storage the API is really using.
Open a second tab to try two organisers at once. Re-run `python scripts/seed.py --reset` to start over, and `python scripts/seed.py --delete winter-wedding-demo` to delete demo state after use.

### Local AWS path (SAM CLI + DynamoDB Local)

The same Lambda handler runs inside a Python Lambda container via SAM, storing state
in DynamoDB Local on a private Docker network:

```powershell
./scripts/local-aws.ps1
```

Local mode refuses any non-local DynamoDB endpoint and uses dummy credentials.
The dev server above builds the identical API Gateway event and is a fallback when
Docker is unavailable. Nothing here is deployed to the cloud.

## Tests

```powershell
python -m pytest -q
cd web; npm test
cd web; npx playwright test
```

Playwright starts its own seeded in-memory API (port 3100) and Vite (port 5174),
then runs the full two-tab journey: confirm, six moves, a second organiser's lock,
the rejected stale approval, the conflict and tested remedy, consented split, four
moves, approval, reload and usher view. A second test checks keyboard operation.
`SHOTS=1 npx playwright test` refreshes the images in `docs/screenshots/`.

The pytest suite covers the three worked outcomes from the brief, solver results
against exhaustive search on tiny cases, tampered proposals (moved lock, broken
separation, missing person, another event's proposal), stale writes, duplicate
approval on retry, error codes and the local-endpoint guard.

Performance: `python scripts/benchmark.py --trials 20 --cold 5` (warmed trials plus fresh-process cold starts). Recorded results, including
hardware and solver settings, are in [docs/evidence](docs/evidence/).

## Layout

| Path | Contents |
|---|---|
| `backend/shaadios/` | Pydantic models, CP-SAT solver, independent validator, move ordering, explanations, service, Lambda handler, storage adapters, dev server |
| `web/` | React + TypeScript + Vite client: venue map (SVG), accessible table list, guest and group editor, proposal review, usher handoff |
| `infra/` | SAM template and Lambda container Dockerfile |
| `scripts/` | Example generator, seed/reset, benchmark, local AWS launcher |
| `examples/wedding-400.json` | The fictional 400-place wedding (data contract) |
| `tests/` | pytest suites |
| `docs/` | Technical notes, submission notes, usability template, screenshots, evidence |

## Screenshots

| Landing page |
|---|
| ![](docs/screenshots/00-landing.png) |

| Six-move proposal | Conflict with a tested remedy | Usher view |
|---|---|---|
| ![](docs/screenshots/03-six-moves.png) | ![](docs/screenshots/05-conflict.png) | ![](docs/screenshots/08-usher.png) |

| Heater fails at T01 | Tested release of a promise | CSV check by row |
|---|---|---|
| ![](docs/screenshots/10-heater-failed.png) | ![](docs/screenshots/11-release-offer.png) | ![](docs/screenshots/13-csv-check.png) |

| How we know it is right | Another organiser saved | Approved, petals fall |
|---|---|---|
| ![](docs/screenshots/14-evidence.png) | ![](docs/screenshots/15-live.png) | ![](docs/screenshots/07b-approved.png) |

| A new wheelchair need is flagged |
|---|
| ![](docs/screenshots/16-new-need.png) |

## Limitations

- The SAM + DynamoDB Local path was run end to end on 17 December 2026 (see `docs/evidence/sam-local-2026-12-17.md`). The automated Playwright tests use the same handler through the plain local server, not SAM.
- No usability session has been run yet (template in `docs/usability-session.md`).
- Local demonstration only: no authentication or per-event authorisation. A two-tab demo does not establish multi-user access control.
- The reference case has few movable guests. `scripts/scale_benchmark.py` adds generated 500- and 1,000-place weddings (`docs/evidence/scale-2026-12-17.json`): up to 500 places every case was proven fewest within 4.4 s (95th percentile). At 1,000 places with half or all parties movable, the app returns a checked 6-move plan in about 5.3 s but cannot always prove it is the fewest; it says so ("Fewer moves may be possible"). Fictional data on one laptop, not a general performance claim.
- No cloud deployment. `infra/cloud-template.yaml` and `docs/cloud-deploy.md` are written and pass `sam validate --lint`, but have never been deployed.
- Warmth and access come from the venue team; a coordinate on the drawing cannot verify an aisle or a route.
- A valid final layout does not by itself guarantee a walking sequence; swaps with no free place are flagged for coordination.

## AI tools

Code in this repository was written with help from Claude (Claude Code). The app needs no AI service at runtime.
