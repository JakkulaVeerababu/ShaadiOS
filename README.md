<h1 align="center">
  <a href="https://jakkulaveerababu.github.io/ShaadiOS/#welcome"><img src="docs/showcase/shaadios.jpg" width="100%" alt="ShaadiOS — A place for every guest. Winter Hacks 2026, Team Elite Forces."></a>
</h1>

<p align="center">
  <strong><a href="https://jakkulaveerababu.github.io/ShaadiOS/#plan">Open&nbsp;the&nbsp;wedding</a></strong>
  &nbsp; · &nbsp; <a href="https://jakkulaveerababu.github.io/ShaadiOS/ShaadiOS-demo.mp4">Watch&nbsp;the&nbsp;demo&nbsp;(2:54)</a>
  &nbsp; · &nbsp; <a href="#shaadios-on-aws">AWS&nbsp;deployment</a>
  &nbsp; · &nbsp; <a href="docs/project-overview.md">Feature&nbsp;guide</a>
  &nbsp; · &nbsp; <a href="#run-it-locally">Local&nbsp;setup</a>
  &nbsp; · &nbsp; <a href="#elite-forces">Team</a>
</p>

<p align="center">
  <a href="docs/evidence/planner-release.md"><img alt="275 test runs passed on the documented release" src="docs/showcase/checks.svg"></a>
  <a href="backend/shaadios/solver.py"><img alt="OR-Tools CP-SAT" src="docs/showcase/solver.svg"></a>
  <a href="web/src/App.tsx"><img alt="React and TypeScript" src="docs/showcase/client.svg"></a>
  <a href="backend/shaadios/"><img alt="Python 3.12" src="docs/showcase/server.svg"></a>
  <a href="web/src/browserSolver.ts"><img alt="WebAssembly" src="docs/showcase/wasm.svg"></a>
</p>

**ShaadiOS repairs wedding seating plans when guests arrive late or a heater fails.** It minimises table changes, explains each move and gives ushers directions once the organiser approves.

**Try the public demo without signing in.** Invited organisers can [open the private AWS workspace](https://demo.d2nd8pqydnvdke.amplifyapp.com/). The [film chapters](docs/demo-script.md) cover a blocked approval at 1:03 and the AWS deployment at 2:14.

## Eight seats are free. Why move anyone?

Dinner is about to start. **392 guests** are seated across **40 tables**. The Sharma family calls to confirm all eight places. Nani needs a warm table with wheelchair space. Only **T01** has both, and Dadi and her companion have been promised their seats there.

The eight empty chairs are scattered across three tables. Here's how the family can sit together while Dadi stays exactly where she is.

![Before, T01 has four empty seats and T02 and T03 have two each. After, the two friends are at T03, four cousins at T02 and eight Sharmas at T01. Each table seats ten.](docs/showcase/repair.svg)

**Why six is the minimum.** To free eight places at T01, the four cousins must leave. Neither T02 nor T03 has four free seats. Moving the two college friends from T02 to T03 makes room for all four cousins. The Sharmas can now join Dadi at T01.

**400 seated · 386 keep their tables · 6 move · 8 receive their first seats.** The [reference wedding](examples/wedding-400.json) has 386 promised places. The [scale trials](#benchmarks) test the solver with those restrictions removed.

## Try it in one minute

1. [Open the planner](https://jakkulaveerababu.github.io/ShaadiOS/#plan). Choose **Start a fresh demo** for a separate copy, then **Sharma family → Confirm all 8 as one party**.
2. Choose **Find a plan**. Open **How we know this is right** to see the six-move lower bound and seven independent checks.
3. Choose **Preview moves → Play**. Watch the friends move first. Switch between **Current** and **Proposed** to compare the charts.
4. **Approve plan**, open **Arrival desk**, search for `G396` and select Kavya Sharma. Choose **Show seat pass** to find T01 on the map.

[![Animation of the three proposed steps. Two friends leave T02 for T03, four cousins leave T01 for T02, then eight Sharmas enter T01.](docs/showcase/replay.gif)](https://jakkulaveerababu.github.io/ShaadiOS/#plan)

[View the still image](docs/showcase/planner.png) · [Read the step-by-step example](docs/project-overview.md#the-problem-in-one-wedding) · [Try the two-tab challenge](docs/browser-demo.md#a-two-tab-rehearsal)

> The public demo uses fictional guests and runs in your browser. It saves changes in that browser profile. Use two tabs in the same profile to test collaboration. Keep private wedding data out of both demos.

## What happens when the plan breaks?

| Try a disruption | What ShaadiOS does |
|---|---|
| **The friends have to stay.** Before approval, choose **What if they stay at T02?** | The [simulator](https://jakkulaveerababu.github.io/ShaadiOS/#simulate) tests the new promise on a copy. The intact group no longer fits. If the cousins agree to sit in pairs, a different plan moves four people. The original proposal stays open. |
| **A heater fails.** Open [Resilience check](https://jakkulaveerababu.github.io/ShaadiOS/#resilience) on a fresh wedding. Check the heated tables and select T01. | The planner identifies Dadi's promised table as the conflict. It tests a two-person move to T02. Releasing the promise requires agreement. |
| **Two organisers disagree.** [Lock the friends in a second tab](docs/browser-demo.md#a-two-tab-rehearsal) while the first has a proposal open. | The older proposal becomes stale. The system refuses approval, preserves the new promise and prompts the first organiser to reload. |
| **A guest needs a different table.** Try [Move or swap](https://jakkulaveerababu.github.io/ShaadiOS/#move) before confirming the Sharmas. | Moving the cousins directly to T02 would put 12 guests at a table for ten. Swap them with the college friends and preview both tables before committing. |

### From the planner to the reception desk

[![The organiser's dashboard showing three movement routes, the six-move minimum and all seven checks passing.](docs/showcase/planner.png)](https://jakkulaveerababu.github.io/ShaadiOS/#plan)

| [Move or swap](https://jakkulaveerababu.github.io/ShaadiOS/#move) | [Guest seat pass](https://jakkulaveerababu.github.io/ShaadiOS/#arrivals) |
|---|---|
| [![Manual swap preview for the cousins and college friends.](docs/showcase/swap.png)](docs/showcase/swap.png) | [![Kavya's approved T01 pass, with the entrance and mandap marked.](docs/showcase/seat-pass.png)](docs/showcase/seat-pass.png) |
| The organiser can check a proposed exchange against the same seven rules as an automatic plan. | Scan an invitation or search by ID. The desk checks the approved revision before showing or printing a pass. |

**On the floor**, ushers acknowledge each step and mark it complete. If a new change invalidates their route, directions pause. The usher sheet and seat passes support **English, हिन्दी and తెలుగు**.

<details>
<summary><strong>Watch Hall view switch between seats, vacancies, warmth and wheelchair access</strong></summary>

![Hall view cycles through four layers. Eight places are available across three tables, six near heaters and one for a wheelchair.](docs/showcase/hall.gif)

Press **Ctrl+K** or **⌘K** to find a guest, table or tool. In **Hall view**, use the arrow keys to inspect tables without showing guest names. Press **Esc** to return.

</details>

<details>
<summary><strong>Browse the rest of the toolkit</strong></summary>

- [Create a wedding](https://jakkulaveerababu.github.io/ShaadiOS/#import) using sample sheets or CSV templates. Validate rows and columns before importing. Export the seating chart and waiting list separately.
- Add walk-ins, correct guest needs, record cancellations, protect promised places and keep specific guests apart. Review saved changes in the activity history.
- [Rehearse 12 disruptions](docs/project-overview.md#what-the-simulator-covers), including table closures, reduced capacity and lost wheelchair spaces. Compare two trials without editing the saved chart.
- Print QR invitations, correct check-ins, follow [usher instructions](https://jakkulaveerababu.github.io/ShaadiOS/#usher) and prepare [vendor updates](docs/messaging.md) for catering, the venue or the usher lead.
- [View the welcome screen](docs/showcase/welcome.jpg) or [read the full feature guide](docs/project-overview.md).

</details>

## What makes the repair work

**The solver counts each person who changes tables.** A first assignment costs zero moves. Moving a family of four costs four. Required warmth is a hard rule. Among plans with the same number of moves, the solver favours those that satisfy more warmth preferences.

| Decision | How the system handles it |
|---|---|
| Which tables are possible? | [OR-Tools CP-SAT](backend/shaadios/solver.py) assigns each movable group to one eligible table after reserving promised seats. [Browser search bounds](web/src/repairBounds.ts) narrow the choices before solving. |
| Is the plan valid? | A separate [validator](backend/shaadios/validator.py) checks the guest list, groups, promises, capacity, wheelchair spaces, required warmth and separation rules. It runs before a proposal is issued and again at approval. |
| Can we claim the fewest moves? | Only when the solver proves it. A feasible plan may still improve. A timeout without an answer leaves the question open. Manual swaps report feasibility only. |
| Is it safe to give directions? | Approval checks the current revision. [Handoff logic](backend/shaadios/handoff.py) preserves completed work when possible and flags full-table swaps that need coordination. |

[Solver model](docs/technical-notes.md#solver-model) · [API and storage](docs/technical-notes.md#api) · [Reference cases checked by exhaustive search](tests/test_reference_dataset.py)

## ShaadiOS on AWS

**Mumbai · 20 December 2026** &nbsp; [Deployment evidence](docs/evidence/aws-deployment.md) · [Cloud template](infra/cloud-template.yaml) · [Deployment guide](docs/cloud-deploy.md)

Two coordinators can open the same wedding. If one makes a promise while the other is solving, the older plan must never overwrite that decision. The hosted planner checks who can act, which wedding they can change and whether their copy is current.

| What we tested | What happened |
|---|---|
| **Open the hosted planner** | An invited organiser opened the wedding. A separate viewer signed in through Cognito with an authenticator and saw a read-only workspace. Anonymous requests returned **401**. |
| **Repair a fictional wedding** | In an isolated Lambda and DynamoDB trial with a simulated API identity, the solver seated **400 guests**. Six moved, 386 kept their tables and eight received their first seats. All seven rules passed. |
| **Protect the approved plan** | The same trial rejected a viewer’s proposal with **403** and a stale edit with **409**. The approved plan produced three usher instructions. |

```mermaid
flowchart LR
    UI["Amplify · React planner"] <-->|"Invitation + MFA"| ID["Amazon Cognito"]
    UI -->|"ID token + request"| GW["API Gateway"]
    GW -->|"Verified identity"| FN["Lambda · Python"]
    FN -->|"Check role"| Roles[("DynamoDB · Memberships")]
    FN -->|"Propose"| Solve["CP-SAT + rule checks"]
    Solve -->|"Preview"| UI
    FN -->|"Approve if revision matches"| DB[("DynamoDB · Weddings")]
```

The [narrated film](https://jakkulaveerababu.github.io/ShaadiOS/ShaadiOS-demo.mp4#t=134) shows the hosted sign-in screens and summarises the cloud trial. The earlier two-tab sequence uses SAM and DynamoDB Local. [English captions](docs/ShaadiOS-English.srt) are available separately.

### Other ways to run ShaadiOS

| Mode | Compute and storage | What has been verified |
|---|---|---|
| [GitHub Pages](https://jakkulaveerababu.github.io/ShaadiOS/#welcome) | React, TypeScript and a [WebAssembly worker](web/src/browserSolver.ts) with browser storage | A working standalone demo, including two tabs in one profile. Changes stay on that device. |
| [Local Python](#run-it-locally) | Vite, the Python API handler, OR-Tools and a local file | Full planner and usher journeys with an isolated test API. |
| [AWS tools on a laptop](#local-aws-path-sam-cli--dynamodb-local) | AWS SAM CLI, Lambda container and DynamoDB Local | [Earlier end-to-end checks](docs/evidence/repair-2026-12-19.md#local-lambda-and-dynamodb-checks) covered conditional writes, stale approvals and route changes. |

<details>
<summary><strong>How the local AWS rehearsal checks an approval</strong></summary>

```mermaid
flowchart TD
    UI["React planner"] -->|"Proposal + revision"| API["SAM local API · Lambda handler"]
    API --> S["OR-Tools CP-SAT"]
    S -->|Candidate| V["Independent validator"]
    S -->|Conflict| E["Test possible remedies on a copy"]
    E --> UI
    V -->|Checked proposal| UI
    UI -->|Organiser approves| A["Recheck rules and revision"]
    A -->|Conditional write| DB[("DynamoDB Local")]
    DB -->|Approved steps| U["Usher sheet and arrival desk"]
    DB -->|Stale revision| R["Reject save and reload"]
```

</details>

## Benchmarks

[Run a 1,000-guest wedding](https://jakkulaveerababu.github.io/ShaadiOS/#scale) in the browser. These generated weddings have **zero locked guests** and the same eight-person disruption. CP-SAT proved the minimum and all seven checks passed in each recorded run. The eight new arrivals count separately from guests who moved or stayed.

| Guests | Moved | Stayed | Solver time |
|---:|---:|---:|---:|
| 400 | 6 | 386 | 2.38 s |
| 500 | 6 | 486 | 1.41 s |
| 1,000 | 6 | 986 | 1.78 s |

Each time is a single [Chromium worker measurement](docs/evidence/planner-release.md#browser-scale-trial) from the local preview. Timings vary with the device and the seating rules.

**Where the search gets harder.** In a [separate Python benchmark](docs/evidence/planner-release.md#python-benchmark), all 18 plans passed validation. At 1,000 places with 984 movable guests, median solve time was **5.113 s**. The solver found a six-move plan but could not prove it was the minimum within the search budget. [Inspect the raw trials](docs/evidence/scale-2026-12-18.json).

## Tests

The 20 December audit fixes passed **130 backend tests** and **113 frontend tests**. These cover [locked parties](tests/test_guest_editing.py), [guest edits and group splits](web/src/GuestEditor.test.tsx), [Cognito expiry](tests/test_access.py) and [private review files](web/src/Review.test.tsx). See the [issue-by-issue results](docs/evidence/issue-1.md) and [separate AWS checks](docs/evidence/aws-deployment.md).

**[275 passing test executions](docs/evidence/planner-release.md)** on the [earlier planner release](https://github.com/JakkulaVeerababu/ShaadiOS/commit/a56418f1c3915dc43f73a590174b914c69ee39da).

| pytest | Vitest | Local API | Standalone |
|---:|---:|---:|---:|
| 128 | 100 | 32 | 15 |

Playwright ran 32 journeys with the local API and repeated 15 against the standalone build. A separate [public smoke test](web/e2e/browser-demo.cjs) covered concurrent edits, consent, approval, reload, usher instructions, import and heater failure.

[Reproduce the tests and benchmarks](docs/evidence/planner-release.md#reproduce-the-checks) · [Inspect the browser journeys](web/e2e/) · [Browse the backend tests](tests/)

## Run it locally

Use Python 3.12 and Node.js 22.12 or newer. From a fresh checkout, install the dependencies once. The commands below use PowerShell.

```powershell
git clone https://github.com/JakkulaVeerababu/ShaadiOS.git
Set-Location ShaadiOS
python -m pip install -r backend/requirements-dev.txt
npm.cmd ci --prefix web
python scripts/local_studio.py
```

Open [localhost:5173](http://localhost:5173/#welcome). On Windows, double-click **[Start ShaadiOS.cmd](Start%20ShaadiOS.cmd)** next time. Keep the terminal open while using the app. Press Ctrl+C there to stop the services it started.

The launcher preserves `.local/reception-studio.json`. If both services are already running, it reopens that session. For a separate sample wedding, choose **New wedding → Use sample sheets → Check sheets → Create wedding**.

<details>
<summary><strong>Manual startup and repository map</strong></summary>

From the repository root, in one terminal, start the API with its separate default file store.

```powershell
python scripts/seed.py --if-missing
Set-Location backend
python -m shaadios.devserver --port 3000
```

In a second terminal at the root, start the web client.

```powershell
Set-Location web
npm.cmd run dev
```

| Directory | Contents |
|---|---|
| [backend/shaadios](backend/shaadios/) | Models, solver, independent checks, handoff, storage and Lambda handler |
| [web/src](web/src/) | React planner, guest tools, map, browser solver and translations |
| [examples](examples/) | Fictional wedding, CSV templates and reference cases |
| [scripts](scripts/) | Demo launcher, data import, benchmarks and local AWS setup |
| [infra](infra/) | SAM templates and Lambda container |
| [docs](docs/) | [Technical notes](docs/technical-notes.md), [evidence](docs/evidence/) and [screenshots](docs/showcase/) |

</details>

### Local AWS path (SAM CLI + DynamoDB Local)

Install the dependencies above, start Docker and install the AWS SAM CLI. Stop the regular local launcher first. From the repository root, use two terminals.

| Platform | Terminal 1 · API and database | Terminal 2 · Planner |
|---|---|---|
| Windows PowerShell | [`./scripts/local-aws.ps1`](scripts/local-aws.ps1) | `npm.cmd run dev --prefix web` |
| macOS or Linux | [`bash scripts/local-aws.sh`](scripts/local-aws.sh) | `npm run dev --prefix web` |

Wait for the API on port 3000, then open [the local planner](http://localhost:5173/#plan). The Bash launcher uses `python3` and a local Docker Unix socket. Both launchers use dummy credentials and an in-memory database. Stopping the database container clears its contents.

## Field testing and privacy

- The venue team supplies warmth and accessibility information. The hall drawing cannot verify aisle clearance. Check walking routes with the venue team.
- Use fictional data. The public rehearsal runs in your browser. The AWS workspace requires an invitation and an authenticator. QR codes identify invitations. Staff still need to confirm guest identity.
- [Vendor updates](docs/messaging.md) prepare WhatsApp and SMS drafts for review. Automatic delivery is disabled in the demos.
- A [wedding planner session](docs/usability-session.md), [independent Hindi and Telugu reviews](docs/language-review.md), physical camera trials and printer checks are pending. [Review the demo](https://jakkulaveerababu.github.io/ShaadiOS/#review) or [open the printable invitation](docs/review-invitation.png).

---

## ELITE FORCES

| Team member | Role | Work on ShaadiOS |
|---|---|---|
| [Veerababu Jakkula](https://github.com/JakkulaVeerababu) | **Team lead · Full-stack development** | Built the planner and seating solver, designed the interface and deployed the AWS infrastructure. |
| [Rahul Pamula](https://github.com/Rahul-pamula) | **Code review · Quality assurance** | Reported seating and interface edge cases and compiled the [pre-submission audit](https://github.com/JakkulaVeerababu/ShaadiOS/issues/1). |

Built for [Winter Hacks 2026](https://www.wemakedevs.org/aws/winter) · Shaadi Seating Solver

<details>
<summary>Tools and credits</summary>

OpenAI Codex and Claude Code assisted with development and testing. OpenAI ImageGen created the [winter garden illustration](web/public/garden.webp) used in the app and banner. The planner uses Lucide icons, Fraunces and Inter. The solver runs without a generative AI service. [Third-party notices](web/public/third-party-notices.txt).

</details>
