# ShaadiOS

[**Try the live demo**](https://jakkulaveerababu.github.io/ShaadiOS/) · [Watch the captioned video (2m 32s)](https://jakkulaveerababu.github.io/ShaadiOS/ShaadiOS-demo.mp4) · [Review the planner or translations](https://jakkulaveerababu.github.io/ShaadiOS/#review)

**ELITE FORCES** · Veerababu Jakkula (lead) and Rahul Pamula

**Repair a seating plan after a late RSVP.** Built for [Winter Hacks 2026](https://www.wemakedevs.org/aws/winter).

[Project overview and feature list](docs/project-overview.md) · [Try a move or swap](https://jakkulaveerababu.github.io/ShaadiOS/#move) · [Open the arrival desk](https://jakkulaveerababu.github.io/ShaadiOS/#arrivals)

Dinner is about to start. A family of eight has just confirmed, and one of them
needs both warmth and a wheelchair place. The only suitable table is near the
heaters, where Dadi is already seated and promised her place. ShaadiOS finds the
smallest set of moves that seats everyone, shows each move before anyone is
redirected, and lets the organiser approve it. The organiser makes the final decision.

All guest data in this repository is fictional. The public app runs CP-SAT in your browser and saves changes in that browser profile. Use the same profile for both tabs. Choose **Start a fresh demo** to replay the wedding without erasing any work.

### Try a disruption without changing a seat

| Try it | What to look for |
|---|---|
| [Simulate a late RSVP](https://jakkulaveerababu.github.io/ShaadiOS/#simulate) | On a fresh demo, run the trial and preview all three steps. Eight people arrive, six change tables and 386 stay put. |
| [Find the heater that matters most](https://jakkulaveerababu.github.io/ShaadiOS/#resilience) | Check the four heated tables. Select T01 and try the alternative if Dadi and her companion agree to move. |
| [Run a 1,000-guest wedding](https://jakkulaveerababu.github.io/ShaadiOS/#scale) | Choose **Run simulation**. A generated wedding has 100 tables, no promised places and eight late guests. Inspect the evidence and compare with smaller trials. |

The simulator works on a copy. A simulation cannot publish a seating assignment, change an RSVP or replace a proposal awaiting approval.

The video shows the local AWS implementation. Run it with the [local AWS instructions](#local-aws-path-sam-cli--dynamodb-local) or follow the [public rehearsal guide](docs/browser-demo.md) without installing anything.

![ShaadiOS proposing six moves to seat a late family of eight](docs/screenshots/03-six-moves.png)

[Release verification](docs/evidence/repair-2026-12-19.md) · [Printable review invitation](docs/review-invitation.png) · [Technical notes](docs/technical-notes.md)

## The story in one minute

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
   OR-Tools CP-SAT. Run record: [`docs/evidence/sam-local-2026-12-18.md`](docs/evidence/sam-local-2026-12-18.md).

## How the local AWS implementation fits together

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
| Handoff | Ushers acknowledge and complete steps in order. Refreshing, recalculating or approving an identical plan preserves progress. Unsafe changes pause the sheet until a revised order is approved. Duplicate names include guest IDs. |
| Rehearsal | Try 12 changes, compare two results and replay the routes. From a proposal, choose **What if they stay at T02?** to test an extra promise and a consent-based alternative. |
| Arrival desk | Print invitations, scan a QR code, open an image or search by guest ID. Check-in and destination display require a current, complete approval. Check-ins and corrections are shared between tabs of this browser profile. |
| Cancellation | "Cancel attendance…" (with confirmation) frees the party's places in the approved chart; the same repair flow then uses them. With the late family confirmed and the college friends cancelled: **4 moves instead of 6**. |
| Venue change | Open a table and record what the venue team reports (heater failed, fewer places, table unusable). The chart is kept, affected guests are flagged on a banner and the map, and settled guests move only through an approved plan. T01's heater failing: "Dadi and companion are promised T01, which is no longer warm" plus a tested option to release that promise (2 moves to warm T02). |
| CSV import | Choose **New wedding** to download templates or load the sample sheets. Check both files, see errors by file, row and column, then create a separate wedding. Choose whether unseated guests are confirmed or pending. The browser remembers the last five wedding links. Creation is available in the browser demo and on the local API. |
| Compare | Switch the map between current and proposed seats. After changing inputs and solving again, compare proposed moves, new assignments, total seated and unmet warmth wishes with the last successful proposal in this tab. |
| Explore and export | Zoom the hall, search by table ID, filter by availability or access and browse guests by status or need. Download the saved chart and waiting list separately. Partial and unapproved charts are labelled. Unsafe or outdated charts cannot be exported. |
| Paused directions | An unsafe or out-of-date chart pauses the usher view. After a correction, refresh the latest revision to see approved instructions. |
| Solver evidence | Each proposal opens a "How we know this is right" panel: how the search was narrowed (131 parties, 128 fixed by promises, 114 table options ruled out, 6 real choices), the proven lower bound from CP-SAT, and the seven rules the independent checker verified with counts. |
| Live awareness | Every open tab checks for newer revisions every 4 seconds. When another organiser saves, a banner names the change ("Locked College friends at T02.") and says the open proposal can no longer be approved. The server still enforces this with HTTP 409. |
| Activity history | Each saved revision adds one short line (confirm, lock, split, cancel, venue change, approval), newest first, capped at 40 entries. Lines say what changed, never anyone's needs. |
| Usher languages | The usher sheet switches between English, हिन्दी and తెలుగు, remembered on that device. Names and table numbers are never translated. The translations have not been reviewed by a native speaker on the team yet. |
| Guest and rule editing | Correct a name or edit a guest's needs (requires warmth, requires a wheelchair place, prefers warmth), add a walk-in to a party or as a new party, and add or remove a sit-apart rule. No reason is stored. A new need on a seated guest flags their table and goes through the same repair: explanation, tested release, plan, approval. |
| Checked against the design document | `examples/reference/` holds the dataset and expected results written before any code. `tests/test_reference_dataset.py` reproduces all four scenarios, including the number of distinct best plans (1, 2, 0, 2), counted by brute force with the independent validator only. |
| Chart from scratch | A test seats all 400 guests from an empty chart with every rule met, so the same engine also plans a first seating. |
| Welcome page | Start at [the illustrated introduction](http://localhost:5173/#welcome), switch between the original and repaired tables, open a demo, or import a new wedding. **About** brings the introduction back. |
| Larger weddings | CP-SAT starts with a candidate assignment when one is available. The app distinguishes a proven minimum, a feasible plan, an impossible request and a search that timed out without an answer. |

## Run it locally

Requirements: Python 3.12, Node 20+. Docker and AWS SAM CLI for the AWS path.

### Open the local demo on Windows

After installing the Python and web dependencies below, double-click **[Start ShaadiOS.cmd](Start%20ShaadiOS.cmd)**. It opens the [welcome page](http://localhost:5173/#welcome) on this computer. Keep the launcher window open while using the app. Press Ctrl+C in that window to stop the services it started.

On a fresh start, the launcher saves the fictional wedding in `.local/reception-studio.json` and preserves it across restarts. It runs locally with external messaging disabled. If both ShaadiOS services are already running, it reopens that session with its existing storage. The separate manual commands below use the default store.

### Try the planner

1. Open the [planner](http://localhost:5173/#plan) and press **Ctrl+K** or **⌘K**. Search for `T01` or a guest. Select **Access** to see free wheelchair spaces or **Warmth** to see heated tables.
2. Select **Hall view** for a room overview without guest names. Select a table or use the left and right arrow keys to review it. Press **Esc** to return to the planner.
3. Start with a fresh sample wedding. Choose **Move or swap** and move **Cousins** to **T02**. The direct move needs 12 places at a 10-place table. Switch to **Swap**, choose **College friends** and preview the six changes. Check the current and proposed charts, then discard the preview. Manual plans are checked for feasibility and make no claim to move the fewest people.
4. Select **Sharma family**, confirm all eight and choose **Find a plan**. Inspect the proposed moves and rule checks. Choose **Approve plan** to save them. For a rehearsal that leaves the chart untouched, use the [crisis simulator](http://localhost:5173/#simulate).
5. From the [arrival desk](http://localhost:5173/#arrivals), find a confirmed guest, choose **Show seat pass** and try English, Hindi or Telugu. The printable view shows one guest, their table and the hall map. It checks the approved revision again before printing.

### Manual setup

```powershell
pip install -r backend/requirements-dev.txt
python scripts/seed.py --if-missing
Set-Location backend
python -m shaadios.devserver --port 3000
```

In a second terminal:

```powershell
Set-Location web
npm ci
npm run dev
```

Open the [planner](http://localhost:5173/#plan), [new wedding](http://localhost:5173/#import) or [printable usher sheet](http://localhost:5173/#usher).
The footer shows which storage the API is really using.
For an isolated rehearsal, use **New wedding → Use sample sheets → Check sheets**, keep the pending RSVPs and click **Create wedding**. Open the resulting URL in both tabs. When using file storage, run `python scripts/seed.py --delete EVENT_ID` from the root to remove that wedding after use.

### Local AWS path (SAM CLI + DynamoDB Local)

The same Lambda handler runs inside a Python Lambda container via SAM, storing state
in DynamoDB Local on a private Docker network:

```powershell
./scripts/local-aws.ps1
```

Run this instead of the Python dev server. Leave it running and start the web client in a second terminal. The launcher preserves any existing demo in a running DynamoDB Local instance. The default Docker database uses in-memory storage, so stopping its container clears local weddings. Use fictional records only.

Local mode refuses any non-local DynamoDB endpoint and uses dummy credentials.
The dev server above builds the identical API Gateway event and is a fallback when
Docker is unavailable. The public GitHub Pages version uses the [browser build](docs/browser-demo.md). No AWS cloud services need to be provisioned for either demo.

## Tests

See the [19 December checks and results](docs/evidence/repair-2026-12-19.md). The [static browser smoke test](web/e2e/browser-demo.cjs) and [six deployment checks](web/playwright.static.config.ts) run separately against a preview or GitHub Pages.

```powershell
python -m pytest -q
Set-Location web
npm test
npm run build
npx playwright install chromium
npx playwright test
```

Playwright starts its own seeded in-memory API (port 3100) and Vite (port 5174),
then runs the full two-tab journey: confirm, six moves, a second organiser's lock,
the rejected stale approval, the conflict and tested remedy, consented split, four
moves, approval, reload and usher view. A second test checks keyboard operation.
`$env:SHOTS="1"` followed by `npx playwright test` refreshes the images in `docs/screenshots/`.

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

| Compare alternatives | Check each heater | Rehearse a route |
|---|---|---|
| ![Comparing six moves and four](docs/screenshots/18-simulator.png) | ![Four heater tests with T01 flagged](docs/screenshots/19-resilience.png) | ![Cousins moving from T01 to T02](docs/screenshots/20-replay.png) |

| Check in by invitation | Acknowledge a direction |
|---|---|
| ![Fictional guest QR and approved destination](docs/screenshots/21-arrival.png) | ![Usher checklist showing the first step acknowledged](docs/screenshots/22-usher.png) |

| Importing checked sheets |
|---|
| ![New wedding from checked sample sheets](docs/screenshots/17-import.png) |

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

## Privacy and operations

- [Protected deployment](docs/cloud-deploy.md) includes Cognito sign-in, PKCE, authenticator-app MFA, API Gateway authorization and per-event permissions for organisers, viewers and ushers. An administrator can grant, inspect or revoke membership using [the access script](scripts/event_access.py).
- [Vendor updates](docs/messaging.md) can prepare WhatsApp and SMS drafts after approval and consent. The optional Twilio path restricts recipients by event and prevents duplicate dispatch. Live sending is disabled in both demos.
- [Volunteer review](https://jakkulaveerababu.github.io/ShaadiOS/#review) offers separate planner, Hindi and Telugu tasks. The reviewer can copy answers privately or preview an issue before posting.

## Limitations

- The SAM + DynamoDB Local path was run end to end on 19 December 2026 (see [local verification](docs/evidence/repair-2026-12-19.md)). The automated Playwright tests use the same handler through the plain local server.
- A [wedding planner session](docs/usability-session.md) and [independent human language reviews](docs/language-review.md) are pending. Automated checks and AI-assisted proofreading have been completed.
- The public and local demos use fictional records and have no sign-in. Neither is suitable for private wedding data. The public site does not sync between devices.
- The reference wedding has few movable guests. The [earlier Python benchmark](docs/evidence/scale-2026-12-18.json) used different examples from the [browser trials](docs/evidence/repair-2026-12-19.md). All 18 Python plans passed independent validation. For the hardest 1,000-place case with 984 movable guests, the median time was 5.113 s. The solver found a six-move plan without proving the minimum. Results vary by device and disruption.
- The optional AWS cloud template passes `sam validate --lint`. Hosted Cognito, role enforcement against a live account and provider delivery remain unverified.
- Warmth and access come from the venue team; a coordinate on the drawing cannot verify an aisle or a route.
- A valid final layout does not by itself guarantee a walking sequence; swaps with no free place are flagged for coordination.

## AI tools

Claude Code and OpenAI Codex assisted with implementation and testing. OpenAI ImageGen created the winter garden artwork in `web/public/garden.webp`. The interface uses Lucide icons and locally served Fraunces and Inter fonts. The [web client notices](web/public/third-party-notices.txt) include the bundled solver, CSV, font, icon and React licences. The app needs no AI service at runtime.
