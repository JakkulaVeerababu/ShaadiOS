# ShaadiOS — submission notes

**Team ELITE FORCES** · Veerababu Jakkula (team lead) and Rahul Pamula

[Repository](https://github.com/JakkulaVeerababu/ShaadiOS) · [Try the browser planner](https://jakkulaveerababu.github.io/ShaadiOS/) · [Watch the local AWS walkthrough](https://jakkulaveerababu.github.io/ShaadiOS/ShaadiOS-demo.mp4)

## Short abstract

ShaadiOS helps an organiser handle last-minute seating changes at a winter
wedding. It takes the existing chart, guest groups, warmth requirements,
wheelchair places and seating restrictions as inputs. A constraint solver
(Google OR-Tools CP-SAT) looks for a valid plan that moves as few existing
guests as possible. The organiser can inspect the changes, decide whether a
flexible group may split and approve the result. A revision check protects
decisions made by another coordinator while the calculation was running.

## Where AWS fits

AWS SAM CLI runs the Python Lambda handler in Docker. DynamoDB Local stores each wedding and its proposed repairs. When another organiser locks a table, the old approval fails its revision check with HTTP 409. A retry of an accepted approval returns the saved result. The walkthrough shows the local app and a summary from a separate test run. The public website lets judges try the same core repair with OR-Tools WebAssembly in their browser.

## Tools and credits

Claude Code and OpenAI Codex assisted with development and testing. OpenAI ImageGen created the winter garden illustration. The app uses Google OR-Tools CP-SAT, the cp-sat-wasm port, React, TypeScript, Vite, Papa Parse, Python, Pydantic, Boto3 and AWS SAM. [Bundled libraries, fonts and icon notices](../web/public/third-party-notices.txt) accompany the public demo. The reference guest list is fictional.

## What makes it worth showing

A chart shows where the gaps are. ShaadiOS also explains which promises must be
kept, which few people would need to move, and how the answer changes when a
family agrees to a different arrangement. Every proposal is checked by a second,
independent rule checker before it can be approved.

## Evidence (recorded, fictional data)

| Judging area | What we can show |
|---|---|
| Idea and impact | The late family of eight; the only warm table with a wheelchair place already holds Dadi. Usability feedback: **not yet collected** (see `docs/usability-session.md`). |
| AWS implementation | Python Lambda handler, SAM template (`infra/template.yaml`), Lambda container with OR-Tools, DynamoDB conditional writes on `revision`. Ran end to end under `sam local start-api` with DynamoDB Local: 6-move plan, stale approval rejected with 409, conflict, consented split, 4-move approval, idempotent retry, usher handoff (`docs/evidence/sam-local-2026-12-18.md`). The AWS stack runs locally. GitHub Pages hosts the browser version. |
| Design and usability | Floor plan with seat-level occupancy, text table list equivalent, keyboard-operable map, explicit consent step, usher view without private needs, in English, Hindi or Telugu, with per-move Done ticks. A live banner tells an organiser when someone else saved, and an activity list shows every revision. Screenshots in `docs/screenshots/`. |
| Execution | 6 moves / 386 unchanged (proven optimal), 4 moves / 388 unchanged after a consented split, impossible case with a tested remedy, stale approval rejected with HTTP 409. Also cancellation (4 moves instead of 6), a heater failure with a tested release of a promise, and CSV import with row-level errors. Each proposal carries its own evidence: the CP-SAT lower bound and seven independent rule checks with counts. Guests and sit-apart rules can be edited, and a new need goes through the same repair. The design document's own dataset and four expected outcomes are reproduced exactly, including the count of distinct best plans. The latest run passed 101 pytest, 42 Vitest and 17 Playwright tests. The browser can create a separate local wedding from checked sheets, compare revisions and export the saved seating chart. Timing in `docs/evidence/`. |
| Recorded demo | The captioned recording runs for 151.92 seconds. It closes with local AWS run evidence and the team credits. |

### Earlier timing on 17 December (4 workers, 5 s limit)

For the current solver see the [18 December verification](evidence/sam-local-2026-12-18.md). It includes three timed trials for each generated configuration.

| Scenario | Movable guests | Median | p95 | Status |
|---|---|---|---|---|
| Zero change (original 392) | 6 | 0.017 s | 0.026 s | OPTIMAL |
| Late family | 14 | 0.013 s | 0.029 s | OPTIMAL, 6 moves |
| Cousins in pairs | 14 | 0.020 s | 0.032 s | OPTIMAL, 4 moves |
| Friends locked | 12 | 0.001 s | 0.002 s | INFEASIBLE |
| Crowded, few locks | 394 | 1.08 s | 1.17 s | OPTIMAL, 6 moves |
| 500 places, only required locks (generated) | 484 | 3.41 s | 4.35 s | OPTIMAL, 6 moves |
| 1,000 places, half locked (generated) | 537 | 5.06 s | 5.21 s | FEASIBLE, 6 moves (not proven) |
| 1,000 places, only required locks (generated) | 984 | 5.28 s | 5.34 s | FEASIBLE, 6 moves (not proven) |

Fresh-process cold start (import OR-Tools + load + solve), 5 runs: median 1.90 s,
max 2.09 s. This is not a Lambda container cold start. Hardware and every run are
in `docs/evidence/benchmark-2026-12-17.json`. The reference case has few movable
guests, so these numbers are not a general performance claim.

## Demo storyboard (≤ 2:40)

1. T01 with Dadi and four free places; 392 seated, 8 free.
2. Confirm the LATE family; waiting becomes 8.
3. Find a plan: friends T02→T03, cousins T01→T02, family to T01. Six people move.
4. Tab B locks the friends. Tab A's approval is rejected (409); the lock survives.
5. Recalculate: no plan; "Can Cousins … sit in pairs?" offered after a tested copy.
6. Tick consent, recalculate: four moves, approve.
7. Reload; 400 seated, 388 of 392 keep their tables; usher view shows approved destinations only.

## Submission requirements

The [official rules](https://www.wemakedevs.org/aws/winter/rules) require a public repository, a short write-up and a public or unlisted YouTube video under three minutes. The GitHub Pages video is a viewing copy. Confirm the YouTube link opens signed out. Submit once through the [official event page](https://www.wemakedevs.org/aws/winter) before the deadline on 20 December 2026. Each member must complete AWS Builder Center student verification.
