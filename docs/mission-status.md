# Mission status

A mission works an epic or an initiative until every ticket is done. `mission status` answers "what is the next move" for one mission as stable JSON, so an orchestrator, a hook or any other tool on the machine can read it without re-deriving the rules.

## Command

```sh
flight-rules mission status epic <id>
flight-rules mission status initiative <id>
```

The scope is explicit because GitHub epic ids (issue numbers) and initiative ids (Project numbers) are both integers and cannot be told apart.

The command fetches the scope, plans its dependency waves, reads the open tickets' pull requests in one batched query, reads the merge policy from `origin/<default branch>` (see `merge-policy`) without refreshing it, and prints one JSON object on stdout. Warnings go to stderr as well as into the JSON `warnings` array. The command only reads; it never starts, merges, comments or transitions anything.

It is also the `mission-status` operation, available through the SDK and MCP with `{ "scope": "epic" | "initiative", "id": "<id>" }` and the same JSON as its result.

Exit status is non-zero when the status lists a dependency cycle, after the JSON has been printed.

Without a pull request host (no `repo` in config) or when the host fails, the command still runs: every `pr` is `null`, a warning says `PR signals were unavailable` with the reason, and every in-progress or in-review ticket waits with `merge-state-unknown`. When a configured host fails, `todo` tickets wait too, because a pull request already opened for one cannot be ruled out; with no host configured they can still start.

The status of each blocker outside the mission (from `crossEpicEdges`) is read from the tracker; while a blocker is open, its dependents stay blocked.

## Shape (`v: 1`)

```json
{
  "v": 1,
  "scope": { "kind": "epic", "id": "352", "title": "Example epic" },
  "epicInFlight": "352",
  "complete": false,
  "next": ["merge", "start"],
  "counts": { "startable": 1, "inFlight": 0, "mergeable": 1, "awaitingHuman": 0, "blocked": 1, "done": 2 },
  "startable": [],
  "inFlight": [],
  "mergeable": [],
  "awaitingHuman": [],
  "blocked": [],
  "done": [],
  "cycles": [],
  "crossEpicEdges": [],
  "warnings": []
}
```

| Field | Meaning |
| --- | --- |
| `v` | Always `1`. |
| `scope` | `kind` is `epic` or `initiative`; `id` and `title` are as the tracker reports them. |
| `epicInFlight` | The earliest epic (in the initiative's order) with a started but open ticket, else the first epic with an open ticket; `null` when no epic has open tickets. |
| `complete` | True only when every ticket is done. |
| `next` | The sorted set of agent actions present in any item: `close`, `merge`, `remediate`, `start`. |
| `counts` | The number of items listed in each bucket. |
| `startable`, `inFlight`, `mergeable`, `awaitingHuman`, `blocked`, `done` | Buckets of items; every ticket is in exactly one. |
| `cycles` | One sorted id list per dependency cycle among open tickets, ordered by first id. |
| `crossEpicEdges` | `{ ticket, ticketEpic, blockedBy, blockerEpic, justification }` for each blocked-by link that crosses an epic boundary; `blockerEpic` and `justification` may be `null`. |
| `warnings` | Human-readable notes, such as unavailable pull request signals or truncated lists. |

### Item

```json
{
  "ticket": { "id": "353", "title": "Add the classifier", "status": "in-review", "epicId": "352" },
  "wave": 0,
  "action": "merge",
  "pr": {
    "number": 401,
    "url": "https://github.com/example/repo/pull/401",
    "state": "open",
    "isDraft": false,
    "headSha": "0123456789abcdef0123456789abcdef01234567",
    "baseRefName": "main"
  },
  "reasons": [{ "code": "policy-ready", "detail": "#401 is ready to merge at 0123456789abcdef0123456789abcdef01234567" }]
}
```

| Field | Meaning |
| --- | --- |
| `ticket.status` | `todo`, `in-progress`, `in-review` or `done`, normalized across trackers. |
| `wave` | Dependency wave, from `0`. Never negative: a done ticket is wave `0`; a ticket in or behind a cycle is one past the last planned wave. |
| `action` | One of the actions below. |
| `pr` | `null` when no pull request matches the ticket. With several matches an open one beats a merged one, then the highest number wins; closed pull requests never match. `state` is `open`, `merged` or `closed`. |
| `reasons` | One to eight coded reasons for the action. |

## Actions

| `action` | Bucket | Meaning |
| --- | --- | --- |
| `start` | `startable` | Wave 0, no open blocker, and the ticket's epic is the epic in flight. An agent may begin the ticket. |
| `merge` | `mergeable` | The merge policy says the pull request is ready. |
| `remediate` | `inFlight` | An agent can fix what blocks the pull request: threads, a changes-needed verdict, conflicts, a stale branch, failing checks or a draft. |
| `close` | `inFlight` | The pull request merged but the ticket is still open. |
| `wait` | `inFlight` | Nothing for an agent to do; time clears it, such as pending checks or a ticket in progress with no pull request yet. |
| `human` | `awaitingHuman` | Only a person can clear it: a hold label, a `never` policy, branch protection, an escalated verdict, truncated checks, or a ticket in review with no pull request. |
| `none` | `blocked` or `done` | A done ticket is in `done`; a ticket that cannot start yet is in `blocked`. |

## Reason codes

`code` is one of the following; `detail` is free text of at most 200 characters.

| Code | Used with | Meaning |
| --- | --- | --- |
| `ticket-done` | `none` | The ticket is done. |
| `ready-to-start` | `start` | Wave 0, no open blocker, epic in flight. |
| `external-blocker` | `none` | A blocker outside the mission is open. |
| `waiting-on-blocker` | `none` | A blocker inside the mission is open, or the ticket sits behind a blocked ticket or a cycle. |
| `epic-not-in-flight` | `none` | The ticket's epic is not yet the epic the mission works. |
| `no-open-pr` | `wait` | In progress with no open pull request. |
| `in-review-without-pr` | `human` | In review but no pull request matches. |
| `merged-pending-close` | `close` | Pull request merged, ticket open. |
| `policy-ready` | `merge` | The merge policy allows the merge at the head sha. |
| `policy-never`, `not-open`, `draft`, `hold-label`, `no-reviewer-verdict`, `verdict-not-approved`, `verdict-stale`, `checks-pending`, `checks-failed`, `checks-truncated`, `unresolved-threads`, `conflicting`, `merge-state-unknown`, `merge-state-blocked`, `behind` | `remediate`, `wait`, `human` | The merge-policy blockers described in `merge-policy`. |

## Ordering

Items in every bucket are sorted by `wave`, then by ticket id: numerically when both ids are all digits, otherwise lexically. `next`, `cycles` and each cycle's ids are sorted. `crossEpicEdges` keep the planner's order.

## Limits

A reader may rely on these bounds; the command enforces them and adds a warning when it truncates.

| Bound | Value |
| --- | --- |
| Items per bucket | 200 |
| Cross-epic edges | 200 |
| Ticket ids in one cycle | 200 |
| Cycles | 50 |
| Reasons per item | 8 |
| Reason detail | 200 characters |
| Warnings | 50, each at most 500 characters |
| Titles | 500 characters |
| Ticket ids | 1 to 64 characters |
| Wave | 1000 |

## Versioning

`v` is the version of this shape. Adding a field is a minor change and does not change `v`, so a reader must ignore fields it does not know. Renaming or removing a field, narrowing a documented enum, or changing what a field means bumps `v`. A reader should ignore a status whose `v` it does not know.
