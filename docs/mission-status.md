# Mission status

A mission works an epic or an initiative until every ticket is done. `mission status` answers "what is the next move" for one mission as stable JSON, so an orchestrator, a hook or any other tool on the machine can read it without re-deriving the rules.

## Command

```sh
flight-rules mission status epic <id>
flight-rules mission status initiative <id>
```

The scope is explicit because GitHub epic ids (issue numbers) and initiative ids (Project numbers) are both integers and cannot be told apart.

The command fetches the scope, plans its dependency waves (see `wave` and `plannedWave` under [Item](#item)), resolves each open ticket's repository (see [Repositories](#repositories)), reads that repository's open tickets' pull requests in one batched query and its merge policy from `origin/<default branch>` of its local clone (see `merge-policy`) without refreshing it, one read per repository and all repositories at once, and prints one JSON object on stdout. Warnings go to stderr as well as into the JSON `warnings` array. The command only reads; it never starts, merges, comments or transitions anything.

It is also the `mission-status` operation, available through the SDK and MCP with `{ "scope": "epic" | "initiative", "id": "<id>" }` and the same JSON as its result.

Exit status is non-zero when the status lists a dependency cycle, after the JSON has been printed.

The status also carries the run stored for this mission (see [The stored run](#the-stored-run)), so a session that lost its context to compaction gets everything it needs back from this one command.

Without a pull request host (no `repo` in config) or when the host fails, the command still runs: every `pr` is `null`, a warning says `PR signals were unavailable` (naming the repository when the ticket has one) with the reason, and every in-progress or in-review ticket waits with `merge-state-unknown`. When a configured host fails, `todo` tickets wait too, because a pull request already opened for one cannot be ruled out; with no host configured they can still start. A failure is per repository: only that repository's tickets wait, tickets in other repositories are read normally, and nothing starts because of the failure.

## Repositories

A ticket's work can live in another repository than the one the mission was launched in. Each open ticket is resolved to one repository:

- Its own `repository`, when it has one.
- Otherwise config `repo`, but only when no ticket in the mission names a different repository. In a mixed mission an unset ticket is never guessed: it is a `human` item with reason `repository-unset`.

The launch directory is used as the clone of config `repo` only when its `origin` is that repository; otherwise, and for every other repository, the clone locator finds the clone (`repositories` and `repositoryRoots` in config). A repository with no clone gives its tickets `human` with `repository-no-clone`, and one with more than one clone, or a configured path that is not a clone of the repository, gives `repository-ambiguous-clone` with the paths and, when there is one, the reason in the detail. `orchestrate`, `execute-wave` and `execute-work` read these fields to run each ticket in its own repository's clone, wherever they were launched. A repository problem is reported before dependency blocking, so a todo ticket that is blocked and has one is `human`, not `none`; no pull request read is attempted for it. The merge policy of a repository is read only from a clone whose `origin` is that repository; a mismatch gives mode `never` and a warning. A merge decision belongs to a repository and a pull request number together, so two repositories that both have pull request 5 never collide. A tracker issue that lives in another repository than the configured `repo` (its id reads `owner/repo#n`) is placed in its own issue's repository, unless it stores one, and then routed like any other ticket: startable when that repository's clone is found, `repository-*` reasons otherwise. A foreign tracker issue does not make the mission mixed: only a stored `repository` naming another repository does, so local tickets with no stored repository still belong to config `repo` beside it, in mission status and in review planning alike. A pull request is matched to it by its number in that repository (branch `<type>/n-...` or title scope `type(n):`). The work-in-progress cap still counts the whole mission, foreign tickets included.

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
  "repositories": [],
  "warnings": [],
  "run": null
}
```

| Field | Meaning |
| --- | --- |
| `v` | Always `1`. |
| `scope` | `kind` is `epic` or `initiative`; `id` and `title` are as the tracker reports them. |
| `epicInFlight` | The earliest epic (in the initiative's order) with a started but open ticket, else the first epic with an open ticket; `null` when no epic has open tickets. With a subset, a started ticket counts wherever it is, but only an open subset ticket opens a new epic. |
| `complete` | True only when every ticket is done and no `close` item is pending: neither an open epic whose tickets are all done nor a closed ticket with a leftover status label. A `close` item whose `excludedBy` is `subset` or `settled` is not pending, whatever its ticket's status. |
| `next` | The sorted set of agent actions (`close`, `merge`, `remediate`, `start`) present in any item whose `excludedBy` is `null`. It names actions only; pick the tickets from the buckets. |
| `counts` | The number of items listed in each bucket. |
| `startable`, `inFlight`, `mergeable`, `awaitingHuman`, `blocked`, `done` | Buckets of items; every ticket is in exactly one. |
| `cycles` | One sorted id list per dependency cycle among open tickets, ordered by first id. |
| `crossEpicEdges` | `{ ticket, ticketEpic, blockedBy, blockerEpic, justification }` for each blocked-by link that crosses an epic boundary; `blockerEpic` and `justification` may be `null`. |
| `repositories` | One entry per repository the open tickets resolved to, sorted by name: `{ repository, clonePath, signals, policyMode, warning }`. `signals` is `available`, `unconfigured`, `failed`, or `unread` when no pull request read was attempted; `policyMode` is `never`, `when-ready` or `null` when unread; `clonePath` is `null` without a single clone. At most 100. |
| `warnings` | Human-readable notes, such as unavailable pull request signals or truncated lists. |
| `run` | The stored go-ahead, settled items and hold (`run.held`) for this scope on this tracker, found by tracker identity, scope and id from any directory, or `null` when none is stored. |

### Item

```json
{
  "ticket": { "id": "353", "title": "Add the classifier", "status": "in-review", "epicId": "352", "repository": "acme/widget" },
  "wave": 0,
  "plannedWave": 1,
  "repository": "acme/widget",
  "clonePath": "/Users/dev/acme/widget",
  "action": "merge",
  "pr": {
    "number": 401,
    "url": "https://github.com/example/repo/pull/401",
    "state": "open",
    "isDraft": false,
    "headSha": "0123456789abcdef0123456789abcdef01234567",
    "baseRefName": "main"
  },
  "reasons": [{ "code": "policy-ready", "detail": "#401 is ready to merge at 0123456789abcdef0123456789abcdef01234567" }],
  "excludedBy": null
}
```

| Field | Meaning |
| --- | --- |
| `ticket.status` | `todo`, `in-progress`, `in-review` or `done`, normalized across trackers. |
| `ticket.repository` | The `owner/repo` the ticket itself names, or `null` when unset or malformed. |
| `repository` | The repository the ticket was resolved to, or `null` when unresolved. |
| `clonePath` | The local clone that repository is read from, or `null` when there is none or more than one. |
| `wave` | Dependency wave among open tickets, from `0`. Never negative: a done ticket stays wave `0`; a ticket in or behind a cycle is one past the last planned wave. |
| `plannedWave` | The wave the ticket was planned in, counted over every ticket in the scope, done ones included, from `0`. Blockers outside the scope are ignored; a ticket in or behind a dependency cycle is one past the last planned wave. An initiative is one graph, so its numbers run across epics. Capped like `wave`. Optional: an epic's `close` item has none, and it is never `null`. |
| `action` | One of the actions below. |
| `pr` | `null` when no pull request matches the ticket. With several matches an open one beats a merged one, then the highest number wins; closed pull requests never match. `state` is `open`, `merged` or `closed`. |
| `reasons` | One to eight coded reasons for the action. |
| `excludedBy` | `null` when the item counts toward `next`. `settled` for a holding settled item, `subset` for a ticket outside the go-ahead's subset. The item keeps its bucket and action either way. |

## Actions

| `action` | Bucket | Meaning |
| --- | --- | --- |
| `start` | `startable` | Wave 0, no open blocker, and the ticket's epic is the epic in flight. An agent may begin the ticket, unless the mission already has `maxTicketsInFlight` tickets in flight (see Work-in-progress cap). |
| `merge` | `mergeable` | The merge policy says the pull request is ready. |
| `remediate` | `inFlight` | An agent can fix what blocks the pull request: threads, a changes-needed verdict, conflicts, a stale branch, failing checks or a draft. |
| `close` | `inFlight` | The pull request merged but the ticket is still open; or every ticket of an open epic is done (the item's subject is the epic); or a ticket is closed but still carries a non-done status label. |
| `wait` | `inFlight` | Nothing to fix; time clears it, such as pending checks, a review bot at its usage limit (`reviewer-usage-limit`, with its reset time in the detail when known) or a ticket in progress with no pull request yet. |
| `human` | `awaitingHuman` | Only a person can clear it: a ticket whose repository is unset in a mixed mission or has no single clone (reported before dependency blocking), a hold label, a `never` policy, branch protection that no other reason explains, an escalated verdict, truncated checks, or a ticket in review with no pull request. |
| `none` | `blocked` or `done` | A done ticket is in `done`; a ticket that cannot start yet, or that the work-in-progress cap holds back, is in `blocked`. |

## Reason codes

`code` is one of the following; `detail` is free text of at most 200 characters.

| Code | Used with | Meaning |
| --- | --- | --- |
| `ticket-done` | `none` | The ticket is done. |
| `ready-to-start` | `start` | Wave 0, no open blocker, epic in flight. |
| `external-blocker` | `none` | A blocker outside the mission is open. |
| `waiting-on-blocker` | `none` | A blocker inside the mission is open, or the ticket sits behind a blocked ticket or a cycle. |
| `epic-not-in-flight` | `none` | The ticket's epic is not yet the epic the mission works. |
| `wip-limit` | `none` | The mission already has `maxTicketsInFlight` tickets in flight, so this startable ticket waits. |
| `no-open-pr` | `wait` | In progress with no open pull request. |
| `in-review-without-pr` | `human` | In review but no pull request matches. |
| `repository-unset` | `human` | The ticket names no repository and the mission is mixed. |
| `repository-no-clone` | `human` | The ticket's repository has no local clone. |
| `repository-ambiguous-clone` | `human` | The ticket's repository has more than one local clone, or its configured path is not a clone of it; the detail lists the paths and the reason. |
| `merged-pending-close` | `close` | Pull request merged, ticket open. |
| `closed-with-stale-status` | `close` | The ticket is closed but still carries a status label that is not a done status, such as `status:in-review`. |
| `epic-complete` | `close` | Every ticket of the epic is done and the epic is still open. The item's `ticket` is the epic. |
| `policy-ready` | `merge` | The merge policy allows the merge at the head sha. |
| `policy-never`, `not-open`, `draft`, `hold-label`, `no-reviewer-verdict`, `verdict-not-approved`, `verdict-stale`, `reviewer-usage-limit`, `checks-pending`, `checks-failed`, `checks-truncated`, `unresolved-threads`, `outdated-threads`, `conflicting`, `merge-state-unknown`, `merge-state-blocked`, `behind` | `remediate`, `wait`, `human` | The merge-policy blockers described in `merge-policy`. |

## The stored run

`flight-rules mission start` records the go-ahead a person gave for a mission, `flight-rules mission settle` records the items a run has given up on, and `flight-rules mission hold` and `flight-rules mission unhold` pause the run and lift the pause. All are stored per person and per tracker, scope and id, so a run survives the session's context being compacted, and a new session can resume it from any directory. A run stored under the old checkout key is still found: `mission status` returns it without changing a file, and the next command that writes or removes the run moves it to the new key. See `mission-stop-hook` for the commands and where the file lives.

```json
{
  "goAhead": {
    "givenAt": "2026-12-07T10:00:00Z",
    "trustedLogins": ["review-bot[bot]"],
    "baseBranch": "main",
    "bases": {},
    "subset": ["353", "354"]
  },
  "settled": [
    {
      "ticket": "353",
      "action": "merge",
      "headSha": "0123456789abcdef0123456789abcdef01234567",
      "reason": "pr merge returned queued",
      "settledAt": "2026-12-07T11:00:00Z",
      "holds": true
    }
  ],
  "held": null
}
```

| Field | Meaning |
| --- | --- |
| `goAhead.givenAt` | When `mission start` recorded the go-ahead, in UTC. |
| `goAhead.trustedLogins` | Review logins whose threads remediation may fix. At most 50. |
| `goAhead.baseBranch` | The branch every repository branches from unless `bases` names its own, or `null` when none was given. |
| `goAhead.bases` | The branch to start from in each repository, keyed by `owner/repo`, from `--base owner/repo=branch`; empty when none was given. At most 50 repositories, each name at most 200 characters. A repository not listed uses `baseBranch`, or its default branch when that is `null`. |
| `goAhead.subset` | The tickets the go-ahead covers, or `null` for the whole scope. At most 200. Tickets outside it stay in their buckets but are left out of `next`. |
| `settled[].ticket`, `action`, `headSha` | The ticket, and the action and pull request head it reported when it was settled. `headSha` is `null` without a pull request. |
| `settled[].reason`, `settledAt` | Why and when it was settled. The reason is at most 500 characters. |
| `settled[].holds` | True while the ticket still reports the same action and head. Only a holding item is left out of `next`. When the item changes, for example a new push or a merge, it returns to `next` and keeps its reason, so a fixed cause never hides an item for good. |
| `held` | `null`, or `{ at, by }` while the mission is paused: when it was first held, in UTC, and the login that held it, `null` when not known. A hold leaves `next` and the buckets unchanged; the Stop hook and `orchestrate` act on it. |

A run keeps at most 200 settled items, one per ticket. Settling a ticket again replaces its entry.

## Ordering

Items in every bucket are sorted by `wave`, then by ticket id: numerically when both ids are all digits, otherwise lexically. `next`, `cycles` and each cycle's ids are sorted. `crossEpicEdges` keep the planner's order.

## Work-in-progress cap

One cap covers building and review together. `maxTicketsInFlight` (config, default 3, a positive integer; set it with `flight-rules config set maxTicketsInFlight <n>`) is the most tickets in flight at once. A ticket is in flight when it is open and either has an open pull request (whatever its action, including settled items and tickets outside the go-ahead's subset), or is in progress with no pull request, or is in review with no pull request. A ticket whose pull request merged and only awaits closing does not count.

When the in-flight count reaches the cap, every `start` item becomes action `none` in `blocked` with reason `wip-limit`. Below the cap, only as many items stay `start` as there are free slots: the earliest by wave, then ticket id, with tickets inside the go-ahead's subset first. Because the cap is applied in the status itself, `next`, the orchestrator and the stop hook agree. Adding the `wip-limit` reason code is not a breaking change, so `v` stays `1`.

## Limits

A reader may rely on these bounds; the command enforces them and adds a warning when it truncates. A truncated bucket keeps, in its own order, the items `next` counts first, then other items whose `excludedBy` is `null`, then excluded ones, so it never hides work `next` names.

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
| Ticket ids | 1 to 200 characters. An id for an issue in another repository reads `owner/repo#n` |
| `wave` and `plannedWave` | 1000 |

## Who owns the format

The mission status format belongs to `@good-ground-collective/agentic-communication-standards`, not to flight-rules. The schema, the actions, statuses, reason codes and every limit above are imported from that package, and flight-rules keeps no copy. `flight-rules mission status` validates what it prints against the standards' `missionSnapshotSchema`, and a merge policy blocker code that the standards do not list as a reason code fails typecheck.

To add or change a reason code, action, field or limit, make the change in the standards package and release it first, then move flight-rules to that version. The tables in this document describe how flight-rules uses the format; the standards define it.

## Versioning

`v` is the version of this shape. Adding a field or a reason code is a minor change and does not change `v`, so a reader must ignore fields it does not know and tolerate reason codes it does not know. Widening a documented bound, such as the ticket id length, also keeps `v`. Renaming or removing a field, narrowing a documented enum or bound, or changing what a field means bumps `v`. A reader should ignore a status whose `v` it does not know.

The optional item `plannedWave` is such a minor addition: `v` stays `1`, and the standards package carries it from `mission.status` 1.5.
