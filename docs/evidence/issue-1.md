# Seating and release audit

[Rahul Pamula’s report](https://github.com/JakkulaVeerababu/ShaadiOS/issues/1) · 20 December 2026 · [Try the fictional wedding](https://jakkulaveerababu.github.io/ShaadiOS/#plan)

## Software checks

On 20 December, **291 test executions passed** across four runs. These included 130 backend tests, 113 frontend tests, 33 end-to-end tests with the local API and 15 end-to-end tests on the standalone demo. The two end-to-end runs cover some of the same workflows. The simulated Bash checks below are counted separately.

| Reported concern | Outcome | Evidence |
|---|---|---|
| Wheelchair markers hidden at busy tables | The map places accessible markers only on actual vacancies, accounting for wheelchair places already in use. | [Map tests](../../web/src/planner.test.ts) |
| Walk-in joins a locked party | Both the Python service and browser command handler now reject a new member if even one existing member is locked. The organiser can obtain agreement to unlock the group or seat the walk-in separately. Rejection leaves the chart and revision intact. | [Python tests](../../tests/test_guest_editing.py) · [Browser tests](../../web/src/browserDomain.test.ts) |
| Wheelchair count exceeds usable places | Lowering capacity clamps wheelchair places. Increasing the wheelchair count above capacity also stops at the limit. | [Venue and reset test](../../web/e2e/live.spec.ts) |
| Guest checkboxes and optional warmth | Reverted or already-saved fields now follow later revisions. Saving sends only outstanding edits. A walk-in can prefer warmth or require it. A requirement takes precedence. | [Editor tests](../../web/src/GuestEditor.test.tsx) |
| Odd-sized groups described as pairs | The preview distinguishes pairs and a single remaining guest. We tested groups of three, four and five, including the consent step. | [Split tests](../../web/src/GuestEditor.test.tsx) |
| Revision resets | The planner detects a lower revision, blocks stale edits and clears the previous selection and proposal when the organiser loads the replacement. Polls no longer overlap. | [Revision 8 to 1 test](../../web/e2e/live.spec.ts) |
| macOS and Linux launcher | The [Bash launcher](../../scripts/local-aws.sh) uses local credentials and checks the database before seeding. Git Bash ran six [simulated startup scenarios](../../tests/test_local_aws.sh) with substitutes for Docker, Python and SAM. Native macOS and Linux end-to-end runs remain unverified. | [Local setup](../../README.md#local-aws-path-sam-cli--dynamodb-local) |
| Create a wedding from CSV | The public rehearsal and local app create a separate wedding after checking both files. Cloud imports remain restricted. | [Import tests](../../web/e2e/import-event.spec.ts) |
| Export a seating chart or restart | The organiser can download a chart with its approval status and start a fresh example without destroying a previous wedding. | [Chart export](../../web/src/PlanningTools.tsx) · [Fresh example](../../web/src/ImportCheck.tsx) |
| AWS deployment | The private workspace was deployed in Mumbai and verified separately. That deployment predates this audit update. The new source and public demo do not automatically deploy to the private AWS account. | [Hosted sign-in and solver results](aws-deployment.md) |

## Checks involving people and accounts

| Check | Status |
|---|---|
| Hindi and Telugu | Phone layout, route order, warnings, progress, private corrections and consent have automated coverage. Independent language assessments remain open. [Review instructions](../language-review.md) |
| Wedding planner | An invitation was sent for a private rehearsal. No independent planner findings have been recorded. [Session guide](../usability-session.md) |
| Demo film | The [narrated film](../demo-script.md) runs 2 minutes 54 seconds. A separate unlisted YouTube upload was published. Signed-out playback there still needs confirmation. |
| Team registration and student status | The roster showed two people. Each member must personally confirm their registration and AWS Builder Center verification. No personal verification records are published. |

Keep [the review form](https://jakkulaveerababu.github.io/ShaadiOS/#review) separate from the walkthrough when recruiting reviewers. Report real observations only with permission.
