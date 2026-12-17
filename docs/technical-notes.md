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
once; they get no variables.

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

All routes under `/events/{eventId}`. State-changing requests carry `baseRevision`.

| Method | Route | Purpose |
|---|---|---|
| GET | `/` | revision, counts, venue, guests, waiting IDs |
| PATCH | `/` | one command: `confirmGroup`, `lockGroup`, `unlockGroup`, `splitGroup` (needs `consentConfirmed: true`) |
| POST | `/proposals` | solve + validate; ID only for a valid candidate |
| POST | `/approvals` | conditional save of a stored proposal |
| GET | `/handoff` | approved destinations only |

Errors: 400 unreadable JSON, 404 unknown event/proposal, 409 stale revision,
422 invalid fields or contradictory input. A search with no solution is a 200 with
`status: "INFEASIBLE"`.

Logs contain one JSON line per request: `requestId`, `route`, `status`, `revision`.
No names or needs are logged.
