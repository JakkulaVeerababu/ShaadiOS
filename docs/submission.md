# ShaadiOS — submission notes

**Team ELITE FORCES** · Veerababu Jakkula (team lead) and Rahul Pamula

[Repository](https://github.com/JakkulaVeerababu/ShaadiOS) · [Try the browser planner](https://jakkulaveerababu.github.io/ShaadiOS/) · [Watch the AWS walkthrough](https://jakkulaveerababu.github.io/ShaadiOS/ShaadiOS-demo.mp4)

## Short abstract

ShaadiOS helps an organiser handle last-minute seating changes at a winter
wedding. It takes the existing chart, guest groups, warmth requirements,
wheelchair places and seating restrictions as inputs. A constraint solver
(Google OR-Tools CP-SAT) looks for a valid plan that moves as few existing
guests as possible. The organiser can inspect the changes, decide whether a
flexible group may split and approve the result. A revision check protects
decisions made by another coordinator while the calculation was running.

## Where AWS fits

AWS Amplify hosts the private planner in Mumbai. Amazon Cognito verifies invited users with an authenticator. API Gateway validates their ID tokens. Lambda checks each wedding role, runs OR-Tools CP-SAT and saves approved changes to DynamoDB only if the revision is current. The film shows both a local SAM rehearsal and the [hosted sign-in and cloud trial](evidence/aws-deployment.md). The public website runs the core repair in a WebAssembly worker without an account.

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
| AWS implementation | The [hosted planner](https://demo.d2nd8pqydnvdke.amplifyapp.com/) accepted the invited organiser and a test viewer. Anonymous API requests returned 401. A separate direct Lambda trial with a simulated identity blocked a viewer write (403), saved a six-move repair and rejected an outdated edit (409). See [AWS evidence](evidence/aws-deployment.md) and [local replay](evidence/sam-local-2026-12-18.md). |
| Design and usability | Floor plan with seat-level occupancy, text table list equivalent, keyboard-operable map, explicit consent step, usher view without private needs, in English, Hindi or Telugu, with per-move Done ticks. A live banner tells an organiser when someone else saved, and an activity list shows every revision. Screenshots in `docs/screenshots/`. |
| Execution | The original plan moves six guests. With a new promise and consent to split the cousins into pairs, four guests move. The solver explains conflicts, tests proposed remedies on a copy and checks seven rules before approval. See the [tested release](evidence/planner-release.md) and [sign-in regression results](evidence/aws-deployment.md). |
| Recorded demo | [2:54, narrated in English with open captions](demo-script.md). The cloud chapter starts at 2:14. |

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

## Local seating sequence in the film

1. T01 with Dadi and four free places; 392 seated, 8 free.
2. Confirm the LATE family; waiting becomes 8.
3. Find a plan: friends T02→T03, cousins T01→T02, family to T01. Six people move.
4. Tab B locks the friends. Tab A's approval is rejected (409); the lock survives.
5. Recalculate: no plan; "Can Cousins … sit in pairs?" offered after a tested copy.
6. Tick consent, recalculate: four moves, approve.
7. Reload; 400 seated, 388 of 392 keep their tables; usher view shows approved destinations only.

## Submission requirements

The [official rules](https://www.wemakedevs.org/aws/winter/rules) require a public repository, a short write-up and a public or unlisted YouTube video under three minutes. The GitHub Pages video is a viewing copy. Confirm the YouTube link opens signed out. Submit once through the [official event page](https://www.wemakedevs.org/aws/winter) before the deadline on 20 December 2026. Each member must complete AWS Builder Center student verification.
