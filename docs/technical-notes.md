# Technical notes

## Request flow

```
browser ──POST /proposals {baseRevision}──▶ Lambda handler
                                           │ load STATE (revision must match, else 409)
                                           │ CP-SAT: min moves, then min unmet warmth
                                           │ independent validator + move recount
                                           │ store PROPOSAL#id (immutable)
browser ◀── status, moves, counts, proposalId (only if valid)

browser ──POST /approvals {proposalId, baseRevision}──▶
                                           │ retry of last approval? return alreadyApplied
                                           │ proposal belongs to event, revision matches
                                           │ validate again against current state
                                           │ put STATE if revision = expected (conditional)
browser ◀── new revision, or 409
```

## Solver model

For each confirmed group *g* (a group can be one person) and eligible table *t*,
`x(g,t) ∈ {0,1}`. Locked groups are fixed in advance and their places subtracted
once. They get no variables. If one locked member fixes a party at a table, other previously seated members who must join them still count as moves.

- Exactly one table per movable group.
- Σ size(g)·x(g,t) ≤ free places at t; Σ wheelchair(g)·x(g,t) ≤ free wheelchair places.
- Tables that are not warm are removed for groups with a warmth requirement.
- Separation: x(a,t) + x(b,t) ≤ 1, or x = 0 at a locked partner's table.
- Objective 1: Σ (members with a prior table ≠ t)·x(g,t). First assignments cost zero.
- Objective 2, only if objective 1 is OPTIMAL: fix the move count, minimise unmet `prefersWarmth`. The first solution is kept if the second search cannot improve it.

## Status messages

| Status | Message | Approve? |
|---|---|---|
| OPTIMAL | Fewest possible changes found. | yes, after validation |
| FEASIBLE | Valid plan found. Fewer moves may be possible. | yes, after validation |
| INFEASIBLE | No plan meets all current requirements. | no; explanation + tested remedies |
| UNKNOWN | Search ended without an answer. | no; retry |
| MODEL_INVALID | Calculation unavailable. | no; diagnostic reference logged |

## Storage

| pk | sk | Write rule |
|---|---|---|
| `EVENT#id` | `STATE` | `ConditionExpression: revision = :expected` (create: `attribute_not_exists(pk)`) |
| `EVENT#id` | `PROPOSAL#id` | `attribute_not_exists(pk)`, never updated |

The state is serialised compactly and measured before saving (limit set to 380 KB,
under DynamoDB's 400 KB item limit). The 400-guest state is roughly 60 KB.

## API

All routes are under `/events/{eventId}`. Changes to an existing event carry `baseRevision`. The local creation route generates its own new event ID.

| Method | Route | Purpose |
|---|---|---|
| GET | `/` | revision, counts, venue, guests, waiting IDs |
| PATCH | `/` | one command: `confirmGroup`, `lockGroup`, `unlockGroup`, `splitGroup` (needs `consentConfirmed: true`), `cancelGroup`, `updateTable` (`warmth`, `capacity`, `wheelchairSpaces`), `updateGuest` (`needsWarmth`, `needsWheelchair`, `prefersWarmth`, `label`), `addGuest` (`label` plus `groupId` or `newGroupName`), `addSeparation` / `removeSeparation` (`guestIds`: two IDs) |
| POST | `/proposals` | solve + validate; ID only for a valid candidate |
| POST | `/approvals` | conditional save of a stored proposal |
| GET | `/handoff` | Approved destinations using current guest labels. If current assignments violate hard rules the response has `paused: true` and an empty instruction list. |
| POST | `/imports/check` | `tablesCsv` + `guestsCsv` text; returns row-level problems or a summary. Never writes. |
| POST | `/imports/create` | Local only. Send both CSV strings, a wedding `name` and `confirmUnseated`. Creates an independent wedding and returns HTTP 201 with the new event. |

### Venue changes and settled guests

`updateTable` changes the venue facts, not the chart. The event view then carries an
`attention` list: tables whose approved occupants no longer meet a hard rule (warmth,
places, wheelchair places, party seating or separation), and whether any of them hold a promised (locked) place.
Repair uses the normal proposal flow. A lock is never broken silently: when a promised
group cannot stay, the explanation says so (`lockedNotWarm`, `lockedOverCapacity`) and
offers `unlockGroups` only if a solve and the independent validator succeed on a copy
with that lock released. The organiser confirms the group's agreement before the lock is
released, then reviews and approves the resulting plan.

### CSV import

`backend/shaadios/csv_import.py` reads `tables.csv` and `guests.csv` (layout in the
module docstring and `examples/csv/`). Each problem carries file, spreadsheet row (header
is row 1), column, message and fix. A sheet with any problem produces no event. Clean
sheets also pass the same whole-file checks as JSON imports. The browser sends the original files again when the organiser selects **Create wedding**. The service rechecks both inputs and conditionally creates a new event under a generated ID. A caller cannot overwrite the wedding named in the URL. The command-line importer remains available for local setup.

When the option to confirm unseated guests is on, they enter the waiting list and can receive their first assignments at approval. Otherwise their RSVPs remain pending. The sample sheets use pending RSVPs. Links to up to five recently created weddings are stored in the current browser. Clearing those links leaves wedding data in the local store.

### Review and handoff

A comparison with the previous successful proposal keeps only counts and the source revision in the current tab. It cannot restore an old proposal. While a stale revision reloads, edit, solve and approval controls stay disabled. Chart export uses only saved assignments. It quotes spreadsheet cells, escapes formula prefixes and excludes unseated guests and seating requirements.

The usher sheet records pending, acknowledged and completed directions. `POST /events/{eventId}/handoff` checks both the event revision and the progress version before updating the next step. A concurrent write produces a conflict. Acknowledgement alone leaves guests at their physical origin. A completed step moves them to the destination. Only the most recent reversible completion can be undone.

On approval, the service rebuilds unfinished routes from those physical origins. Confirmed steps retained from a previous approval become final. An unchanged approval at the current approved revision preserves the sheet. After edits, a valid final chart can still require a different transfer order. The read and write paths pause the old directions in that case. Staff handle coordinated moves together.

### Large repairs in the browser

For large models the solver first tries to keep full, unaffected tables fixed on a temporary copy. If that search fails, the full model still runs. A candidate must pass all seven checks against the original chart. The main search gets those assignments as hints and an upper bound on the number of people moving. A restricted search alone can never certify the minimum.

With a verified candidate moving M guests, a new party cannot improve or tie it at a table where seating them would displace more than M people. When only one table remains, reserve the new party's places for this bound. For an existing party, sum the unavoidable departures at each table, accounting for the fact that a departure from an already overfull table helps relieve the excess. Exclude a placement only when this lower bound exceeds M. [The exhaustive test](../web/src/repairBounds.test.ts) checks this pruning independently against small enumerated charts.

The simulator has no write access to the event store. It posts hypothetical charts to a separate worker and strips the proposal ID before returning any result. A resilience scan changes one table per trial and counts unresolved searches separately. Losing heating or wheelchair capacity counts only the people who require that resource at the affected table.

### Guest check-in

Each invitation QR encodes an application marker, version, wedding ID and guest ID. Names, seating needs and destinations stay out of the code. Staff verify identity separately. The desk checks the latest approved revision before saving attendance. Both local and public versions use browser storage and Web Locks for attendance. A QR image is decoded on the device, and the camera stream stops when the scanner closes.

Errors: 400 unreadable JSON, 404 unknown event/proposal, 409 stale revision,
422 invalid fields or contradictory input. A search with no solution is a 200 with
`status: "INFEASIBLE"`.

Logs contain one JSON line per request: `requestId`, `route`, `status`, `revision`.
No names or needs are logged.
