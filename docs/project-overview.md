# ShaadiOS | Wedding seating planner and disruption recovery

**ELITE FORCES** · Veerababu Jakkula (team lead) and Rahul Pamula
**Winter Hacks 2026** · Shaadi Seating Solver

ShaadiOS helps wedding organisers assign guests to tables, adapt the plan when the venue or attendance changes, and give ushers approved directions. It aims to move as few already seated guests as possible while respecting family groups, promised tables, heating and wheelchair requirements. Organisers retain the final decision.

## The problem in one wedding

Dinner is about to start. A family of eight confirms late. One guest needs both warmth and a wheelchair place. Eight seats are empty, but they are spread across three tables. Dadi and her companion have been promised seats at the warm table the family needs.

In the fictional 400-person example, 392 guests are already seated and 386 have promised places. The system finds a three-step repair.

| Step | Party | From | To |
|---|---|---|---|
| 1 | Two college friends | T02 | T03 |
| 2 | Four cousins | T01 | T02 |
| 3 | Eight arriving family members | Entrance | T01 |

The result seats all 400 people. Six existing guests change tables and 386 stay put. The solver proves that six is the minimum under these rules. The eight arrivals receive their first assignment and are counted separately. If the friends must stay at T02, keeping every party intact becomes impossible. With permission to split the cousins into pairs, the alternative moves four people under the revised rules.

## What people can do

| Area | Working features in the latest local build |
|---|---|
| Wedding setup | Create separate weddings, use sample sheets, import guests and tables from CSV, download templates, locate invalid rows and columns, choose pending or confirmed status for unseated guests. |
| Guest management | Confirm a party, cancel attendance, add a walk-in, correct a name, edit warmth and wheelchair needs, keep guests apart, lock or release promised places and split groups with consent. |
| Seating engine | Generate a first chart or repair an existing one. Minimise moves first, then reduce unmet optional warmth preferences. Show whether the answer is proven optimal, feasible, impossible or unresolved within the search limit. |
| Manual seating | Move one party or swap two parties. Preview capacity and rule conflicts, compare the result, discard it or submit it for approval. Manual proposals make no optimality claim. |
| Interactive map | Zoom the hall, inspect a table roster, filter by vacancies, heating and wheelchair availability, switch between current and proposed charts, and replay movements. |
| Presentation | Use Hall view to display table numbers and counts without guest names. Inspect tables with the arrow keys. An outdated chart pauses the display. |
| Search and navigation | Press Ctrl+K or Command+K to find a person, table or tool. Browse by status or need. Use the table list as an alternative to the map. |
| Venue changes | Record fewer places, a closed table or a failed heater. See affected guests, explanations and possible corrections before approving changes. |
| Simulation | Test 12 scenarios on a copy, compare results, check individual table failures and try generated 400-, 500- or 1,000-person weddings. |
| Approvals | Validate plans twice, detect outdated revisions, prevent conflicting saves, view activity history and compare recent proposals. |
| Arrival desk | Print QR invitations, scan a code or select an image, search by guest ID, check in guests and correct check-ins. Directions require a current, complete approval. |
| Seat passes | Show or print one guest's table, row, position and location on a hall map. Check the approved revision again before printing. |
| Usher coordination | Give staff ordered instructions, record acknowledgement and completion, preserve valid progress and pause unsafe directions. |
| Languages | Switch usher sheets and guest passes between English, Hindi and Telugu. The main planner is in English. |
| Vendor communication | Prepare a WhatsApp or SMS draft for catering, the venue manager or the usher lead. The operator reviews and sends the draft in their messaging app. |
| Exports | Download the seating chart and waiting list separately as CSV. Print invitations, usher sheets and seat passes. |
| Interface | Illustrated welcome page, captioned demo film, interactive seating example, responsive dashboard and keyboard controls. |

## Seven checks before a plan can be approved

1. Each confirmed guest has exactly one valid table.
2. Members of each defined group stay together.
3. Guests with promised places remain at their assigned tables.
4. Table occupancy stays within usable capacity.
5. Wheelchair demand stays within available wheelchair spaces.
6. Guests who require warmth receive warm tables.
7. Guests marked to sit apart receive different tables.

A separate validator checks the result before a proposal is issued and again at approval. The revision check protects newer edits made by another organiser. A feasible seating arrangement can still require human coordination when exchanging guests at two full tables.

## What the simulator covers

Late RSVPs, one heater failing, two heaters failing, table closure, reduced capacity, lost wheelchair space, an accessible walk-in, cancellations, a new separation rule, protecting a table, replanning without existing promises and a larger wedding. Some options depend on the selected wedding's state.

## Technology and deployment

| Component | Implementation |
|---|---|
| Interface | React, TypeScript, Vite, CSS, SVG, Lucide, Fraunces and Inter |
| Local backend | Python, Pydantic and a Lambda-compatible HTTP handler with local file persistence |
| Optimisation | Google OR-Tools CP-SAT in Python and CP-SAT WebAssembly in the separate browser build |
| Data and QR tools | Papa Parse, qrcode.react and jsQR |
| Local AWS testing | AWS SAM CLI, Docker, Lambda handler, Boto3 and DynamoDB Local. Earlier integration runs are documented separately. |
| Hosted workspace | AWS Amplify Hosting, Cognito with authenticator MFA, API Gateway, Lambda and DynamoDB. The [Mumbai deployment checks](evidence/aws-deployment.md) cover organiser and viewer sign-in and a separate cloud seating trial. |
| Messaging | Manual drafts work. The optional Twilio integration requires configuration and live delivery testing. |
| Testing | pytest, Vitest, Playwright and TypeScript build checks |

The optimiser uses mathematical constraints. The app requires no generative AI service at runtime. The public browser demo stores data in the browser profile and does not synchronise across devices. The local file-backed server stores data separately. Use fictional data for these demonstrations.

## Evidence and limits

The release tests recorded 128 Python tests, 100 frontend tests, 32 browser journeys using the local API and 15 browser-only journeys passing. The browser suites overlap. The reference wedding has only six movable seated guests. Separate generated examples test larger search spaces. In an earlier 1,000-place Python benchmark with 984 movable guests, the solver found a valid plan without proving the minimum. Performance depends on the case and device.

The hosted usher sign-in, a real planner usability session, independent Hindi and Telugu reviews and physical printer checks remain unverified. Live WhatsApp and SMS delivery is disabled. The venue team supplies accessibility and heating information. The map cannot certify physical aisle clearance.

## Demonstration guide

1. Open the [planner](https://jakkulaveerababu.github.io/ShaadiOS/#plan). For a repeatable rehearsal, use [New wedding](https://jakkulaveerababu.github.io/ShaadiOS/#import), select the sample sheets, check them, keep pending RSVPs and create the wedding. This preserves earlier approvals.
2. Select the Sharma family, confirm all eight and choose **Find a plan**.
3. Compare the charts, replay the three steps and open the seven validation checks. Show how many people keep their seats.
4. Approve the plan. Open the arrival desk, find a confirmed guest and display a seat pass in another language.
5. Open **Hall view** for the room overview. Finish with a heater failure or a 1,000-person simulation on a copy.

For a local restart, double-click **Start ShaadiOS.cmd** in the project folder. To inspect implementation details, see the repository README, docs/technical-notes.md, docs/messaging.md, docs/cloud-deploy.md and docs/evidence/.
