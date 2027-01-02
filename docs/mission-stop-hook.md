# Mission marker

A mission is a session working an epic or an initiative until its tickets are done. The mission Stop hook must act only in sessions that started one, and leave every other session alone. The marker is how it tells them apart.

A skill can't pass the hook a session id: skills never see one, and handing one over would tie them to a host. So the skill announces the mission with a command, and a hook that does see the session id records it.

## Commands

```sh
flight-rules mission start <epic|initiative> <id> [--trust <login>]... [--base <branch|owner/repo=branch>]... [--subset <ids>] [--session <id>]
flight-rules mission start <epic|initiative> <id> --resume [--session <id>]
flight-rules mission settle <epic|initiative> <id> <ticket> --reason <text> [--action <action>] [--head <sha|none>]
flight-rules mission hold <epic|initiative> <id> [--by <login>]
flight-rules mission unhold <epic|initiative> <id>
flight-rules mission stop [<epic|initiative> <id>] [--session <id>]
flight-rules mission question add <epic|initiative> <id> <question-id> --route <tools|commands> --asks <text> [--ticket <ticket>] [--session <id>]
flight-rules mission question list <epic|initiative> <id>
flight-rules mission question close <epic|initiative> <id> <question-id>
```

Each prints one line of JSON. A mission is identified by the tracker it reads, its scope and its id, so every command runs from the launch directory, or any directory whose config resolves the same tracker, inside a git checkout or not. No command writes a marker; the hook below does that. A bare `mission stop` reads the session's marker to find its run. `mission stop` removes the stored run itself, so the run is cleared even where the hook does not fire, such as in a sub-agent.

| Command | What it does |
| --- | --- |
| `mission start <scope> <id>` | Records the go-ahead as the stored run for this scope on this tracker, replacing any earlier one and its settled items: the trusted review logins (`--trust`, repeat it for more), the base branches (`--base`) and an optional comma-separated ticket subset (`--subset`). Prints `{"mission":"started","scope":…,"id":…,"goAhead":{…}}`. |
| `mission start <scope> <id> --resume` | Reads back the run already stored for this scope on this tracker, from whichever directory it runs in, and changes nothing. It fails when none is stored, and it takes no `--trust`, `--base` or `--subset`, so a new session can never widen a go-ahead. Prints `{"mission":"resumed",…,"goAhead":{…},"settled":[…]}`. |
| `mission settle <scope> <id> <ticket> --reason <text>` | Reads mission status and records the ticket's current action and pull request head with the reason. `--action` and `--head` (`none` for no pull request) name what was attempted; when the ticket now reports something else the settle fails and records nothing, so an item that moved on, such as a queued merge that landed, is never settled under its new action. It also fails when no run is stored or the ticket is not in the mission. Prints `{"mission":"settled",…,"settled":{…}}`. |
| `mission hold <scope> <id> [--by <login>]` | Pauses the mission by storing `held: { at, by }` on the run: `at` is the time in UTC and `by` the `--by` login (1 to 200 characters, no spaces), or `null` without one. Holding a held run changes nothing and reports the first hold. It fails when no run is stored. Prints `{"mission":"held",…,"held":{"at":…,"by":…}}`. |
| `mission unhold <scope> <id>` | Clears `held`. It fails when no run is stored. Prints `{"mission":"unheld",…}`, or `{"mission":"not held",…}` when the run was not held. |
| `mission stop <scope> <id> [--session <id>]` | Removes the run stored for this scope on this tracker and releases the scope lease held by this session. `--session` names the session that started the mission, so a stop from a terminal releases a lease taken with `mission start --session`; without it the holder comes from the environment. Prints `{"mission":"stopped","cleared":[{"scope":…,"id":…}]}`, with an empty `cleared` when none was stored. The hook clears the session's marker. |
| `mission stop [--session <id>]` | Removes only the run this session started, found through the session's marker; the session id comes from `--session`, then `CLAUDE_CODE_SESSION_ID`, then `CODEX_SESSION_ID`. It never removes another session's run. With no session id it removes nothing and prints `{"mission":"stopped","cleared":[],"reason":"no session id; …"}`; pass the scope and id to stop a specific mission. Same output otherwise. |
| `mission question add <scope> <id> <question-id> --route <tools\|commands> --asks <text>` | Records a question that was just asked a person, under the id the route gave it. `--ticket` names the ticket it is about and is left out for a question about the whole mission. `--asks` is what was asked, 1 to 500 characters. Adding an id that is already recorded replaces its entry. It needs no stored run, and fails when the mission already has 200 open questions. Prints `{"question":"recorded",…,"entry":{…}}`. |
| `mission question list <scope> <id>` | Prints `{"questions":[…],"scope":…,"id":…}`, oldest first, with an empty list when none is recorded. A file that cannot be read fails and names the file; it never reads as an empty list. |
| `mission question close <scope> <id> <question-id>` | Removes a question that was answered or dropped. Fails when the id is not recorded. Prints `{"question":"closed",…,"entry":{…}}`. |

`--base` takes a bare branch, which every repository branches from, or `owner/repo=branch` for one repository's own base; repeat it for more. At most one bare branch is allowed. A repository with no base of its own uses the bare branch, or its default branch when there is none. The stored run holds both, as `goAhead.baseBranch` and `goAhead.bases`.

`orchestrate` passes one `--base owner/repo=branch` per repository when the mission spans several, and the bare branch when it has one.

Put options after the id: the hook only recognises `mission start <scope> <id>` followed by options.

## Tracker identity

A mission is keyed by the tracker identity, the scope and the id. The identity is `github:owner/repo` or `jira:<host>`, lowercased, built after environment overrides: `JIRA_HOST` wins over `jiraHost` in the config, and a `--tracker` override picks the tracker. It is part of the key because GitHub epic ids are bare issue numbers that two trackers can share, so epic 352 on `github:acme/widgets` and on `github:acme/gadgets` are two missions.

## The flight-rules home

flight-rules keeps its own state in `~/.flight-rules`, or in the directory named by `FLIGHT_RULES_HOME` when that is set. Mission runs and markers live there because a mission that spans repositories has no repository to hold them. Directories are created `0700` and files `0600`.

A run or marker that exists only in the old location (`$XDG_STATE_HOME/flight-rules/missions/runs/` and `$XDG_STATE_HOME/flight-rules/missions/`, default `~/.local/state/flight-rules/...`) is still read. The next write puts it in the new location and removes the old file, and removing a run or marker removes it from both.

## The stored run

`missions/runs/` in the flight-rules home directory, one file per run, named by a hash of the tracker identity, the scope and the id. The file repeats those three, and a lookup ignores a file whose recorded values differ from the ones it asked for. The folder belongs to one person, and a run is found from any directory, so a mission started in one checkout, or outside any, is resumed from another with its go-ahead and settled items intact. `mission status` returns the run as its `run` field (see `mission-status`).

```json
{
  "v": 2,
  "trackerIdentity": "github:acme/widgets",
  "scope": "epic",
  "id": "352",
  "goAhead": {
    "givenAt": "2026-12-07T10:00:00Z",
    "trustedLogins": ["review-bot[bot]"],
    "baseBranch": "main",
    "bases": { "acme/gadgets": "develop" },
    "subset": null
  },
  "settled": [],
  "held": { "at": "2026-12-07T12:00:00Z", "by": "octocat" },
  "repositories": [{ "repository": "acme/gadgets", "mainCheckout": "/Users/me/Developer/gadgets" }]
}
```

`held` is set while the mission is paused, and is `null` or absent otherwise. Settling and recording a repository keep it, and a fresh `mission start` clears it. A hold is written from outside the session that runs the mission, so `hold` and `unhold` read the run back after writing, write once more if the change did not persist, and fail if it is still missing. `orchestrate` starts nothing while a run is held and ends its turn without `mission stop`; after `unhold` it runs `mission start --resume` and carries on.

`repositories` lists every repository the mission has created a worktree in.

- `flight-rules worktree add <ticket> --mission <scope> <id>` appends `{ repository, mainCheckout }` once per repository, with `repository` the lowercased `owner/repo` of the main checkout's `origin` remote (SSH and HTTPS URLs alike).
- The same entry is added to the calling session's marker.
- A repository with no usable `origin`, a mission with no stored run, and a session with no marker are left alone, with a one-line warning on stderr when the repository could not be recorded. Adding the worktree never fails because of it.
- A worktree that already exists is recorded the same way.
- A run stored without `repositories` is a mission that has recorded none.
- The run is found under the tracker identity on the session's marker when the marker is for this mission, and under the identity of the directory the command ran in otherwise.
- Each recording re-reads the run and marker just before writing, and checks afterwards that its entry persisted, trying once more if a concurrent write replaced it.
- A repeated `mission start` for the same scope and id keeps the run's recorded repositories, and writes a marker holding the stored run's repositories followed by those of the existing marker for the same mission, each once.

### Runs stored under the checkout

Before missions were keyed by tracker, a run (`"v": 1`, with a `repositoryRoot` instead of `trackerIdentity`) was keyed by the main checkout's root. Such a run is still found. When no run exists under the new key, the lookup tries the old key for the main checkout the command runs in, and otherwise scans the runs folders, this one and the old XDG one, for a v1 run with the same scope and id. A v1 run counts only when its `repositoryRoot` reads the same tracker as the key, resolved from that checkout's own config like a launch directory; a run from a checkout that reads another tracker is left alone. A checkout whose tracker cannot be resolved, such as a deleted one, still counts, so its run stays recoverable. One match is read as a v2 run, keeping its go-ahead, its bare `baseBranch` and its settled items, with `bases` empty. `mission status`, as a command or a tool, returns it and changes no file. Commands that write or remove the run, such as `mission start`, `mission settle` and `mission stop`, first store it under the new key and remove the old file. Several matches, the same scope started in two checkouts, fail with an error naming each repository root, because merging them could lose a go-ahead; run `mission stop <scope> <id>` from the checkout whose run is not wanted.

## Open questions

`missions/questions/` in the flight-rules home directory, one file per mission, named by a hash of the tracker identity, the scope and the id like the stored run. It holds the questions the mission has asked a person and not yet closed, so a session that resumes or runs again after compaction can find them and collect their answers instead of asking twice. None of the three `mission question` commands reads the tracker.

Each entry has these fields:

| Field | Meaning |
| --- | --- |
| `questionId` | The id the route gave the question. |
| `route` | `tools` or `commands`, the names `human-interaction` uses. |
| `ticket` | The ticket the question is about, or `null` for the whole mission. |
| `asks` | What was asked, 1 to 500 characters. |
| `sessionId` | The host session that asked, or `null`. The commands route reads an answer only from that session. |
| `askedAt` | When it was asked, in UTC. |

`mission start` and `mission stop` leave the file alone, so the next run on the same scope collects an open question instead of asking it again. A file that cannot be read or parsed is an error that names it, because an empty list would make the agent ask twice.

## Where the marker lives

`missions/markers/` in the flight-rules home directory, one file per session named `<harness>-<session_id>.json`, with every character outside `[A-Za-z0-9._-]` replaced by `_`. Each write goes to a temp file in the same folder and is renamed into place, so a reader never sees a partial marker.

```json
{
  "v": 1,
  "harness": "claude-code",
  "sessionId": "fb8583e4-97fb-4c10-83a9-5decbb6e3fe9",
  "scope": "epic",
  "id": "352",
  "repositoryRoot": "/Users/me/Developer/repo",
  "launchDir": "/Users/me/Developer/repo/packages/app",
  "trackerIdentity": "github:acme/widgets",
  "repositories": [{ "repository": "acme/gadgets", "mainCheckout": "/Users/me/Developer/gadgets" }],
  "startedAt": "2026-12-06T14:00:00Z",
  "consecutiveBlocks": 0,
  "lastFingerprint": null
}
```

| Field | Source |
| --- | --- |
| `harness` | `claude-code` or `codex`, from the hook registration. |
| `sessionId` | `session_id` from the hook payload. |
| `scope`, `id` | The arguments of `mission start`. |
| `launchDir` | The payload's `cwd`: the directory the mission was launched from. The Stop hook resolves config and tracker from here. |
| `repositoryRoot` | The main checkout of the payload's `cwd`: its git top level, or the main checkout when `cwd` is in a linked worktree. Absent when the mission was launched outside a repository. |
| `trackerIdentity` | The tracker identity resolved from `launchDir` when the mission started. Absent when it could not be resolved, and in a marker written before missions were keyed by tracker; the hooks then resolve it from `launchDir` or `repositoryRoot`. |
| `repositories` | Every repository the mission has created a worktree in, `{ repository, mainCheckout }` each, added by `worktree add --mission`. Absent until the first one. |
| `consecutiveBlocks`, `lastFingerprint` | The Stop hook's loop guard. They start at `0` and `null`. |

## For other tools

Other tools may read a session's marker to learn whether it is running a mission.

- **Where:** `missions/markers/<harness>-<session_id>.json` in the flight-rules home (`FLIGHT_RULES_HOME`, default `~/.flight-rules`), the name built as described above. A marker written before the move may still be in `$XDG_STATE_HOME/flight-rules/missions/` (default `~/.local/state/flight-rules/missions/`), under the same file name, until the next write moves it.
- **Missing file means no mission.** A session with no marker is not running one. The hook removes the marker when the session's own shell call runs a stop it recognises (any argument form, including `--session`), and when the mission completes. It is kept when the session ends, so a resumed session is recognised; a leftover marker affects only the session it names.
- **A marker can outlive its mission.** A stop run in a plain terminal, in a subagent, in a pipeline or another command line the hook ignores (see below), or with `--session` given as an unexpanded shell variable leaves the marker in place. Treat a marker as a strong hint, not proof; `flight-rules mission status` is the check.
- **Stable fields:** `v`, `harness`, `sessionId`, `scope`, `id` and `startedAt`. A reader may rely on their names and meaning while `v` is `1`.
- **Ignore unknown fields.** Fields can be added without a new `v`. The other fields in the example above (`repositoryRoot`, `launchDir`, `trackerIdentity`, `repositories`) are not part of this contract.
- **Internal fields:** `consecutiveBlocks` and `lastFingerprint` are the Stop hook's loop guard. Do not read or write them; they can change at any time.
- **Subagents:** a subagent carries its parent's session ID, so it finds the parent's marker. The marker says the session is running a mission, not that the caller is the session itself; a reader that must tell them apart uses the payload's `agent_id`. A mission's ticket agents are subagents, so a reader may treat a subagent of a session with a marker as part of that mission.
- **Read only:** tools must never write or remove a marker. Only the hook does.

## What writes and removes it

`flight-rules hook mission-marker --harness <claude-code|codex>` runs after every shell tool call (PostToolUse). It reads the command from the payload and acts only when a successful call ran one of the mission commands, alone or as one segment of a compound command. Text inside quotes or a heredoc doesn't count.

The hook sees only the overall exit status, so in a compound command a mission command counts only when that status implies it ran and succeeded: the command line has no `||`, and only `&&` follows the mission command. One in a pipeline, backgrounded, or followed by `;` or a newline is ignored. Several qualifying commands apply in order, so the last one decides the marker.

| Shell command | Effect |
| --- | --- |
| `flight-rules mission start <scope> <id> [options]` | Writes the session's marker, replacing any earlier one. A `--resume` that fails writes nothing. |
| `flight-rules mission stop [<scope> <id>] [--session <id>]` | Removes the run stored for the marker's tracker, scope and id, then the marker, and releases the scope lease. `--session` (or `--session=<id>`, before, between or after the scope and id) names the session whose marker goes; without it, the session the hook runs in. A stop that names another scope, or runs against another tracker, changes neither, and a stop that names another session leaves this session's marker alone. |

The hook changes nothing, prints nothing and never blocks when:

- the payload carries `agent_id`, because a sub-agent never starts or ends the parent's mission;
- the command is anything else;
- the command failed, by a non-zero exit code or an error flag;
- the payload is not valid JSON or lacks a session id or a shell command;
- `cwd` is missing or not an absolute path, so there is no `launchDir` to record.

A start outside a git repository does write a marker, with a `launchDir` and no `repositoryRoot`.

## Sessions without a marker

A session that never ran `flight-rules mission start` has no file, so the Stop hook finds nothing and does nothing. Markers are never created for a session by anything else.

# Mission Stop hook

`flight-rules hook mission-stop --harness <claude-code|codex>` runs when the session is about to stop (Stop). It is registered in `hooks/hooks.json` and `adapters/codex/hooks.json` with a 30 second timeout and no `if` field: a Claude Code hook with an `if` on a non-tool event never runs.

## When it blocks and allows

With no marker for the payload's `session_id`, or with an `agent_id` in the payload (a sub-agent's turn), the hook prints nothing and exits 0 before it loads config, builds a tracker or touches the network. With a marker it computes mission status in-process for the marker's scope and id, with config, tracker and git resolved for the marker's `launchDir` (its `repositoryRoot` for a marker without one) rather than the hook's working directory.

| Mission status and stored run | Result |
| --- | --- |
| The stored run is held and `complete` is false | Allows, whatever `next` holds, and resets the loop guard. The marker, run and lease are kept. |
| `next` has `start`, `merge`, `remediate` or `close` | Blocks: prints `{"decision":"block","reason":"…"}` and exit 0. |
| `next` is empty: only `wait`, `human`, `blocked`, settled or out-of-subset items remain, including startable tickets held back with `wip-limit` because the work-in-progress set is full | Allows: prints nothing. |
| `complete` is true | Allows, and removes the stored run and the marker. One detached worktree sweep starts per repository: the one the mission was launched from, when it was launched from one, and each repository the mission recorded, from the marker and the run. |

The hook reads `held` from the stored run itself, because the status it computes carries no run. A held run that is also `complete` is cleaned up as the `complete` row says.

The hook works from the same items as `next`: it leaves out every item with an `excludedBy`, that is settled items that still hold and tickets outside the go-ahead's subset. The reason names up to five items as `#<ticket> <action>`, one per line, and says to run them before stopping. Items are listed mergeable first, then in-flight (`remediate`, `close`), then startable, and within each bucket in the order mission status reports them. When more than five qualify the reason says how many more there are. Running workers show as `wait` items, so the hook does not read `background_tasks`.

## Loop guard

The marker stores a fingerprint of the next items (every ticket and action that can move, not just the five listed) and a count of consecutive blocks. An unchanged fingerprint increments the count; a changed one starts it again at one. After 3 consecutive blocks with an unchanged fingerprint the hook allows the stop and resets the count, so an item that cannot actually move never traps the session. A status with nothing to run also resets the guard, and so does a held run.

## Failing open

The hook allows the stop, printing nothing and exiting 0, on any error: a malformed or non-Stop payload, invalid JSON, a missing config or credentials, a tracker or git failure, a marker it cannot update, or mission status taking longer than its 20 second in-process deadline. A failed status leaves the marker's loop guard as it was. With no Jira token variable set, the hook uses the saved Jira login ([Signing in to Jira](./jira-sign-in.md)). Before it answers, the command waits up to 8 seconds for a Jira login renewal underway in its own process. It then writes its answer and ends its process at once, so a tracker or `gh` call still in flight at the deadline does not hold the session until the host's 30 second timeout. `--deadline-ms <ms>` overrides the 20 second deadline (default 20000); a value that is not a positive integer allows the stop.

## Host limits

Claude Code caps consecutive Stop-hook continuations at 8 and resets the count on each tool call. `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` changes the cap. The hook's own guard of 3 is lower, so it is the one that normally ends a stuck loop. Codex documents no cap, which is why the hook carries its own.

Claude Code's Stop payload carries `session_id`, `stop_hook_active`, `cwd` and `background_tasks`; Codex's carries `session_id`, `turn_id` and `stop_hook_active`. The hook reads only `session_id` and the event name. Both hosts accept the block decision on stdout with exit 0.

## Leases

Two sessions must not drive one mission, or change the main checkout at once. A lease records who holds a scope or the main checkout and when it lapses. A mission scope lease lives in `<flight-rules home>/leases/`, keyed by tracker identity, scope and id, so it needs no repository; it is no longer shared with a container that mounts a repository, and container runs will revisit that. The main checkout lease lives in `<git common dir>/flight-rules/leases/`, which the main checkout, every linked worktree and any container mounting the repository share. Liveness is a renewed time limit, never a process id: a process id means nothing across containers. A holder is a session id, a harness and a host name; paths are never part of it, because a host and a container mount the repository at different paths.

| Lease | File | Taken by | Time limit |
| --- | --- | --- | --- |
| Mission scope | `<flight-rules home>/leases/scope-<hash of tracker identity, scope and id>.json` | `mission start <scope> <id>`, with or without `--resume`, or `mission lease acquire <scope> <id>` | 10 minutes, renewed by the heartbeat, with every other scope lease the session holds |
| Main checkout | `<git common dir>/flight-rules/leases/checkout.json` | `flight-rules git checkout`, `merge`, `commit` and `push` run in the main checkout, for the length of the command | 2 minutes, renewed every 30 seconds while the command runs |

```json
{
  "v": 1,
  "kind": "scope",
  "trackerIdentity": "github:acme/widgets",
  "scope": "epic",
  "id": "449",
  "holder": { "sessionId": "fb8583e4-97fb-4c10-83a9-5decbb6e3fe9", "harness": "claude-code", "host": "build-box" },
  "acquiredAt": "2026-12-10T10:00:00.000Z",
  "renewedAt": "2026-12-10T10:04:30.000Z",
  "expiresAt": "2026-12-10T10:14:30.000Z"
}
```

A scope lease taken before the move still lives in `<git common dir>/flight-rules/leases/scope-<hash of scope and id>.json` and keeps working while it lasts: it blocks another session from taking the scope, the heartbeat renews it there, the worktree sweep treats it as live, `mission lease release` and `mission stop` remove it along with the new one, and the holder taking the scope again moves it to the home directory.

A lease whose `expiresAt` has passed, or lies more than 24 hours ahead, no longer excludes anyone. Files appear whole or not at all, and an expired lease is taken over under a short-lived `.break` guard file beside it, so two sessions racing for it cannot both win.

### Mission start and stop

`mission start` is refused when another live session holds the scope, naming that session's id, harness, host and expiry, and the two ways out: wait for it to expire, or run `flight-rules mission stop <scope> <id>` in that session. The session that holds a scope can run `mission start` or `mission start --resume` again; the lease is renewed. A session that finds an expired lease takes it over. Its output gains a `lease` field with the holder and expiry. `mission start` and `mission start --resume` refuse when no session id can be resolved: they exit non-zero, take no lease and write no run, and the error is the one message every command that needs a session id shares: ``no session id; run this from a Claude Code or Codex session, or pass `--session <id>` ``. The session id comes from `--session`, which wins, then `CLAUDE_CODE_SESSION_ID`, then `CODEX_SESSION_ID`. The checkout lease taken by `flight-rules git` keeps its `unknown` holder when no session id exists.

The scope lease held by the session is released by `mission stop` (both forms), by the mission-marker hook when it sees a successful `mission stop`, and by this hook when mission status is complete. A stop by a session that does not hold the lease leaves it alone.

### Mission lease

`flight-rules mission lease acquire <scope> <id> [--session <id>]` takes the same scope lease for the calling session without recording a run or arming the session's mission marker, so a skill that drains a scope inside one turn, such as execute-wave, can hold the lease without the Stop hook keeping the session going past its wave boundary. It is refused, naming the holder, when another live session holds the scope; the holding session can acquire again to renew. Both acquire and release are refused with that same message when no session id can be resolved, since a lease would otherwise be held as the shared `unknown` holder; `--session <id>` wins over the environment as it does for `mission start`. A lease taken with `--session` is released with the same flag. `flight-rules mission lease release <scope> <id> [--session <id>]` releases the lease only when this session holds it and prints `released` or `not held`. A skill that takes the lease must release it on every exit path, or the scope stays locked until the lease lapses after 10 minutes.

### Heartbeat

The same PostToolUse `*` invocation of `flight-rules hook subagent-status` that keeps sub-agent status renews the leases; there is no second hook. A tool call renews every scope lease the session holds, in the flight-rules home and in the repository, that was last renewed 30 or more seconds ago, whether the session started a mission or took the lease with `mission lease acquire`. A session with a mission marker looks for earlier leases in the repository its mission started in, or the directory it was launched from; one without looks in the repository the tool call ran in, resolved to the shared git common directory without starting git. A sub-agent's tool call carries its parent's session id and renews too, so a parent waiting on a long ticket keeps its leases. A session that holds no lease costs two directory reads. It never fails the hook.

### Checkout lease

Commands that change the main checkout take its lease, renew it every 30 seconds while they run so a long command keeps its hold, and release it when they end, whether they succeed or fail. Another live holder fails the command, naming that holder. A command run in a linked worktree, or outside a repository, takes no lease.

### Clearing a stuck lease

A lease frees itself: a crashed session's scope lease lapses within 10 minutes of its last tool call, and a checkout lease within 2 minutes. To clear one sooner, run `flight-rules mission stop <scope> <id>` in the holding session, or delete the file from `<flight-rules home>/leases/` (or, for a lease taken before the move, `<git common dir>/flight-rules/leases/`; `git rev-parse --git-common-dir` prints the directory). A leftover `*.break` file older than 10 seconds is ignored and replaced; each session writes its own token into the guard and only ever removes a guard that still holds that token.

## Worktree sweep and live sessions

`mission stop <scope> <id>` sweeps the mission's worktrees in every repository the run recorded, and in the checkout it runs from. With one repository the answer is `sweep` or `sweepError`, as before. With several it is `sweeps`, one `{ repository?, mainCheckout, sweep | sweepError }` per repository; `repository` is the `owner/repo` slug and is absent for a checkout the mission did not record, such as the one it ran from; a repository that cannot be swept reports its own `sweepError` and the others are still swept.

While a mission runs, the sub-agent guard against mutating git in a main checkout covers the checkout the mission started in and every `mainCheckout` in the marker's `repositories`; a repository the mission has not recorded is not guarded.

A sweep never removes a worktree with `--force`, never removes one held by a live mission scope lease, and never removes one that contains the working directory of a live session. Two records back the last rule:

| Record | Covers |
| --- | --- |
| Session directories: `$XDG_STATE_HOME/flight-rules/sessions/<harness>-<session>-<agent or main>.json` (default `~/.local/state/flight-rules/sessions/`), written by the same PostToolUse `*` invocation of `flight-rules hook subagent-status`, with the session's and each sub-agent's `cwd` and the time of its last tool call | Every session and sub-agent on this host, including the one whose Stop hook started the detached sweep, and the process running `worktree sweep` or `worktree prune` itself |
| The mission scope lease, in the flight-rules home or, for one taken before the move, the git common directory | A session on another host whose state files this host cannot see |

A record is rewritten at most every 30 seconds unless its directory changed, `SessionEnd` removes the session's records, and `SubagentStop` clears that sub-agent's presence, so a worktree whose only occupant was a finished sub-agent is no longer spared. A record counts while its last tool call is less than 30 minutes old: three times the 10 minute scope lease, because removing a directory out from under a session costs more than keeping a worktree a little longer, so an idle session is still spared while a person reads its answer. A crashed session lapses after the same 30 minutes, and records older than a day are deleted.

The limit: a live session that is silent for more than 30 minutes, or whose state lives on another host or container and whose lease has lapsed, is not protected by either record. Git itself still refuses to remove a worktree with uncommitted changes, and the sweep parks dirty work on a local branch first, so such a session loses its directory, not its work.
