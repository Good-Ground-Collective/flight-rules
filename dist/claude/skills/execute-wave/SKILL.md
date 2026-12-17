---
name: execute-wave
description: "Drains every startable ticket under an epic or initiative, up to maxTicketsInFlight at once, each in its own worktree and ticket subagent running execute-work. Reads the dependency graph through the flight-rules CLI, works only the tickets nothing is blocking, and stops at the wave boundary so a human can review and merge. Never merges and never advances to the next wave on its own. Use when you want to hand an agent a whole epic or initiative instead of one ticket."
---

# Execute Wave

You are handed an **epic or initiative id**. You hand back a set of open pull
requests — one per ticket that was startable — and a report of what parked and
what unblocks when the human merges.

This skill is a driver, not a builder. Every ticket is built by `execute-work`,
which owns branching, the implement/verify loop, committing, the PR, and the
tracker transition, and which runs inside a ticket subagent in its own worktree. You decide **what to work and in what order**, and you decide
nothing else.

**The hard rule: one wave per invocation.** You drain the tickets that are
startable _now_, then stop. You never advance to the next wave, because the next
wave unblocks only when this wave's tickets **close**, and closing requires a
human to merge. An agent that "keeps going" past the wave boundary is an agent
building on unreviewed work.

**Terminal state:** every startable ticket has either an open PR or a recorded
reason it parked, every involved repository's main checkout is clean and on its base branch
with no mission worktrees left, and the user is holding a report they can act on.

## Orchestration context

Read `flight-rules doc orchestration-interface` and `flight-rules doc native-orchestration`. This is a caller-level driver. It dispatches a **ticket subagent** per ticket: a general subagent, not a registered agent, that loads `execute-work` and runs it in its own worktree. The ticket subagent exists for isolation and concurrency. Before each dispatch, initialize the ticket's distinct run ID/task ID and attempt 1 in the caller and retain the chosen base. The brief is the one in `orchestrate`'s "The ticket subagent" section: read it with the `orchestrate` skill, and give each subagent the same contents, including the ticket's own repository, clone root and base. A ticket subagent sits two levels below this caller, since it dispatches its own implementer and verifier; stop before the go-ahead if the host cannot nest that deep. At most `maxTicketsInFlight` ticket subagents run at once (default 3; set with `flight-rules config set maxTicketsInFlight <n>`). That is the explicit caller bound the orchestration docs require when the host does not expose its capacity; never exceed it or the host's own limits.

Human questions require invocation-level `allowHumanQuestions: true` and available `ask`, inherited by sibling skills. Otherwise return `QUESTIONS_DISABLED` or `QUESTIONS_UNAVAILABLE` with the unresolved question at a decision boundary; do not prompt or infer approval. When opted in, ask by the route order in `flight-rules doc human-interaction`, as `orchestrate`'s step 6 says (read it with the brief below), and wait for an actual answer inside the turn, reusing existing answers that already authorize the selected work. Use the native harness for worker dispatch and scheduling. Report a missing named worker or an actual access/capacity failure with its remedy.

## Preconditions

- You are handed an **epic id** or an **initiative id**.
- The session may start outside the repository, such as in `~/Developer`. A ticket's work lives in its own repository: its `repository` field, or config `repo` when no ticket in the scope names a different one. `mission status` reports each ticket's `repository` and `clonePath`; an unset ticket in a mixed scope is a `human` item, never a guess. Find a clone with `flight-rules repository locate <owner/repo>`, which prints `status` (`found`, `missing` or `ambiguous`) and `paths`. A missing or ambiguous clone is a `human` question and nothing is cloned for it.
- Run each repository-specific command from the **clone root of the ticket's repository**, using the tool’s working-directory option or `cd <clone> && <command>`. This includes the parent’s preflight, worktree, Git and PR commands; changing only a worker’s directory is insufficient. Initialize task context for that repository and give workers the same target path. No session restart is needed. Scope, tracker and config commands (`mission status`, `mission lease`, the plan commands, `ticket ...`, `config show`, `config set`) run from the launch directory; when that directory's config resolves no tracker and the mission has one repository, they run from that repository's clone instead. `worktree add --mission`, `pr create --ticket-id` and `pr merge --ticket-id` run in the clone and read the tracker there, so every clone must resolve the same tracker as the directory tracker commands run from; step 2 compares them.
- Every `flight-rules pr` command takes the global `--repository <owner/repo>` option before `pr`, naming the ticket's repository, and runs from the ticket's worktree, or from its clone root when it has none. Plain `gh` commands run from that same directory.
- **Every involved repository's main checkout is clean.** Checked once per repository, here, before any mutation. This skill never checks out a branch, merges or fast-forwards in any main checkout; all branch work happens in worktrees.
- Before the first repository or tracker mutation, run `flight-rules check --workflow execute-wave` in each repository's clone and require `"ok": true` for the workflow’s environment checks. Resolve failed required checks before continuing. Use the native harness for permissions and worker dispatch; no runtime evidence file is required.
- Every ticket has a repository, or the scope is single-repository with config `repo` set. `execute-work` needs the repository to open each PR, and discovering it missing on ticket four means three PRs and a broken run. Settle it now.

## Process

You MUST create a todo per step and complete them in order.

### 1. Resolve the node

If the user said "epic" or "initiative", take them at their word. If they gave a
bare id or a link, resolve it:

```bash
flight-rules epic get <id>
```

If that fails, try:

```bash
flight-rules initiative get <id>
```

State which one you resolved it as before doing anything else. Working an
initiative when the user meant an epic silently widens the blast radius.

If the id is a **ticket**, stop and point the user at `/execute-work`. This skill
does not drive single tickets.

### 2. Preflight, once per repository

Run the precondition checks now rather than letting `execute-work` discover them
per ticket. First read the repositories in scope. The command runs from the launch directory, or from
the repository's clone when the mission has one repository and the launch directory's config
resolves no tracker:

```bash
flight-rules mission status <scope> <id>
```

The repositories in scope are its `repositories` summary and the `repository` of each item.
Name them to the user. A scope whose tickets name no repository has one, config `repo`, and
the rest of this step runs once. Locate each repository's clone with
`flight-rules repository locate <owner/repo>`. A `missing` or `ambiguous` repository, and
every ticket reporting `repository-no-clone`, `repository-ambiguous-clone` or
`repository-unset`, is a `human` question: ask it as step 5 says, before the go-ahead,
showing the repositories and tickets it affects, and never clone anything. Those tickets are
not worked until it is answered.

Then, for each repository with a single clone, run from that clone, one repository at a time:

```bash
flight-rules check --workflow execute-wave
```

Confirm its main checkout is clean (`git status --porcelain` is empty — plain
read-only `git` is fine here).

Compare its tracker configuration with the directory tracker commands run from. Run `flight-rules config show` in the clone and in that directory (the launch directory, or the clone when the launch directory resolves no tracker in a single-repository mission, where the comparison is trivially satisfied), and compare `tracker`, the tracker `repo` (GitHub), `jiraHost` and the status names. Any difference is a `human` question before the go-ahead, asked as step 5 says: move the tracker config to user scope, or align it.

Then forget and sweep worktrees a crashed session left behind in that repository, before any dispatch:

```bash
flight-rules worktree prune
```

It prints one JSON line. It only sweeps worktrees whose mission lease is missing or
expired, so it never touches live work. Report what it forgot or swept, per repository, in step 10.

**Record each repository's base branch.** Read the branch its main checkout is on and keep
its bare name; every ticket of that repository in the wave branches from `origin/<base>`,
which `flight-rules worktree add` fetches. `origin/<base>` appears only in the `--from` value
you pass `execute-work`.

If a base branch is not that repository's default branch, say so and confirm it with the go-ahead in step 5. Draining a wave onto a feature branch is legitimate but rarely what
someone means.

### 3. Plan the graph

For an epic:

```bash
flight-rules epic plan <id>
```

For an initiative:

```bash
flight-rules initiative plan <id>
```

Both print `{"waves": [[…]], "cycles": [], "crossEpicEdges": […]}` and both **throw on a cycle**, after
printing. A cycle is a breakdown bug, not a work item: stop, show the cycle, and
send the user to `/break-down-work`. Never try to pick a starting point inside a
cycle.

`crossEpicEdges` lists every blocked-by edge that leaves its epic, with the
justification recorded on the dependent ticket or `null`. The CLI also prints
each one as a warning on stderr. They don't stop the run, but every one goes in
the report (step 10), and an unjustified one is a breakdown defect to send back
to `/break-down-work`. See `flight-rules doc epic-boundaries`.

Use `initiative plan` — never a loop of `epic plan` calls — when the node is an
initiative. It builds one graph across every child epic, so a ticket blocked by a
ticket in a sibling epic is correctly held back. Per-epic planning cannot see
that edge and would report the blocked ticket as ready. Each ticket in an
initiative plan carries its `epicId`, which step 4 uses to work one epic at a time.

### 4. Select the wave

**Take `waves[0]` and nothing else.** Do not walk `waves[1]`, and do not reach
into later waves for something that "looks independent." Every ticket past wave 0
is blocked by an open ticket, by construction.

Then filter `waves[0]` down to what is genuinely startable:

- **Keep** tickets in the tracker's to-do status.
- **Drop** tickets already in-progress or in-review. They stay in the graph as blockers — that is correct and load-bearing, because a dependent must not start until the blocker merges — but they are not work. `execute-work` leaves a ticket in **in-review**, not closed, so an already-driven ticket reappears in `waves[0]` on every subsequent run. Re-driving it would cut a second branch for work that already has a PR.

**For an initiative, narrow to one epic.** Finish the in-flight epic before
starting another, so the reviewer only ever holds one epic in their head:

1. **Pick the in-flight epic.** It is the epic that already has tickets in
   progress, in review or closed while others are still open. If more than one
   has started, take the earliest in the epic order and name the others in the
   report as also in flight. If no epic has
   started, take the first epic with open tickets in the epic order the
   initiative body records under `### Decisions`. With no recorded order, take
   the first in `flight-rules initiative get <id>`'s `epics` list, and say that
   no order was recorded.
2. **Keep only that epic's tickets** (`epicId`) from the filtered `waves[0]`.
   Drop the others with the reason "another epic is in flight: <epic id>".
3. **Open a second epic only when the in-flight epic is fully blocked on
   something outside the factory's control**: every one of its open tickets is
   parked on a question only a person can answer, or blocked by a ticket or
   system outside this initiative. Waiting
   on the in-flight epic's own PRs to merge is **not** such a block. That is the
   normal wave boundary, so go to step 9 and stop. When you do open a second
   epic, take the next one in the epic order, say which epic is blocked and on
   what, and put the same sentence in the go-ahead (step 5) and the report.

Never work tickets from two epics because they happen to share wave 0.

Report every dropped ticket with its reason. A silently skipped ticket reads as a
ticket that didn't exist.

**If nothing is startable, say precisely why.** The three causes are different
and the user needs to know which one they have:

- Everything in wave 0 is in-review → the wave is already drained; you are waiting on their merges. Go to step 9 to route those PRs for review, then stop. For an initiative, this applies to the in-flight epic: its PRs awaiting merge never justify opening the next epic.
- Wave 0 is empty but later waves aren't → shouldn't happen; report it as a planner inconsistency rather than guessing.
- No open tickets at all → the epic or initiative is done.

### 5. Confirm before spending

Show the wave plan and ask for the go-ahead in the same step, the way `orchestrate`'s step 3
does, by the route order of `flight-rules doc human-interaction`. That order applies here
although no mission has started, so nothing on the host redirects the question.

Write the plan as a markdown file in a temporary folder, never in a checkout. It holds each
ticket's id, its title and its repository, the count, each repository's base branch and
what you dropped and why. Publish it, and ask with it attached. Check pinned comments with
the answer.

Record, collect and wait as `orchestrate`'s step 6 says, recording the go-ahead with
`mission question add` and no `--ticket`. Build the key file, the digest and `--asks` as
`orchestrate`'s step 3 says, with these differences: the first line is `skill execute-wave`,
the repository line is `repository <owner/repo> base <branch>` with no merge part, there are
no `trust` lines, and `--asks` is `execute-wave go-ahead, plan <digest>, <N> tickets`. A
recorded go-ahead counts by the whole-text rule in `orchestrate`'s step 3, so an
`orchestrate` go-ahead is not this one. Close the record with `mission question close` on
every exit path, once the question is answered or dropped. This skill stores no run, so it
settles nothing.

The preflight questions in step 2 and the reviewer question in step 9 are asked the same
way, each with what it needs shown in the same step. On the `complex` route the PR list is
shown with the question.

**Past five tickets, make the cost explicit** before asking. Each ticket runs an
implement/verify loop of up to three iterations with two agents per iteration,
and up to `maxTicketsInFlight` tickets run at once. A twelve-ticket wave is a very
large spend. Each ticket's transcript stays in its ticket subagent and this session
holds only its report. Offer to work a subset in that case, and let the user pick.

Never start draining without an explicit go-ahead. With `allowHumanQuestions` false, publish nothing and return the go-ahead question as `QUESTIONS_DISABLED`.

### 6. Drain, up to the cap

**Take the scope lease first,** after the go-ahead and before the first dispatch, with the
scope (`epic` or `initiative`) and the id you were handed:

```bash
flight-rules mission lease acquire <scope> <id>
```

It holds the same lease `orchestrate` holds, so another session cannot drive this scope
while you drain it, and `worktree prune` never sweeps your worktrees. When another session
holds it, the command refuses and names the holder: stop, report that holder, and dispatch
nothing. It does not start a mission, so no mission marker is written and the session still
ends at the wave boundary. Release it with `flight-rules mission lease release <scope> <id>`
on every exit path from here on (see step 8), after every ticket subagent has returned.

Drain `waves[0]` in order, with at most `maxTicketsInFlight` ticket subagents running at
once:

1. **Dispatch a ticket subagent** for selected tickets, in the background. Before each
   dispatch and each refill, run `flight-rules mission status <scope> <id>` (no
   `mission start` is needed) and dispatch only selected wave-0 tickets it reports as `start`,
   never tickets reported as `wip-limit`, so the cap counts building and open-PR tickets as
   `orchestrate` does. Never re-dispatch a ticket you already dispatched whose subagent has
   not yet moved it to in progress. Give each the brief from `orchestrate`'s "The ticket subagent"
   section: the ticket id, a distinct run ID and task ID, the ticket's repository, its clone
   root and that repository's base branch from step 2, and the
   mission scope and id: `epic` or `initiative` as the scope, with the id you were handed. Every
   `flight-rules worktree add` the subagent runs passes `--mission <scope> <id>` so
   `flight-rules worktree sweep --mission` and `flight-rules worktree prune` find it. The subagent passes `origin/<base>` to `execute-work` as `--from` and
   runs it in the worktree. Passing the base is not optional: it is what keeps ticket three
   from stacking on ticket two.
2. **Wait for completions, then refill.** Each time a subagent returns, collect its report
   and, after the `mission status` check above, dispatch the next `start` ticket until the wave is drained. Never exceed the cap.
3. **Record the outcome** as a short structured entry: ticket id, iterations used, PR URL,
   review verdict, worktree path and branch, and any unresolved `charterConcerns` or
   `openQuestions`. Do not carry the finished subagent's transcript forward; the entry is the
   whole record you need.
4. **Remove the worktree once the PR is open:**

   ```bash
   flight-rules worktree remove <ticket>
   ```

   Run it from the ticket's clone root. It refuses a worktree with uncommitted changes or unpushed commits and never forces. When
   it refuses, run `flight-rules worktree sweep --ticket <ticket>` from the same place, report what it parked, and
   never force removal.

### 7. Handle a ticket that can't finish

A ticket subagent's `execute-work` stops without a PR in several states: three consecutive FAILs, an
`UNVERIFIABLE` verdict, a rejected push, `openQuestions` it can't answer, a ticket
defect where the body points at something a fresh clone can't resolve.

A ticket defect stops before any mutation, so it leaves no branch and a clean
tree. Park it, list its unresolvable references in the report, and keep draining.
Don't patch the ticket from your own machine's files.

**Park the ticket and keep draining.** A sibling that doesn't depend on the
failure has no reason to wait — wave 0 is independent work by definition.

**Parking the work.** A parked ticket leaves uncommitted work in its worktree. Park it and free the worktree in one command:

```bash
flight-rules worktree sweep --ticket <id>
```

Run it from the ticket's clone root. It commits uncommitted work, untracked files included, by explicit path to a local `chore/<id>-park-<timestamp>` branch, keeps any branch with unpushed commits, removes the worktree and never forces. Then:

- **Do not push it.** Do not open a PR.
- **Leave the ticket in in-progress.** That is now true.
- **Say so, loudly, in the report.** The park branch contains code no verifier passed. A human resumes by checking out that branch.

This preserves the invariant that actually matters: **unverified work never reaches a PR.** The other tickets keep running, because each has its own worktree and a parked one cannot dirty them.

**Halt the whole run** — don't park — when the environment itself becomes
untrustworthy: `flight-rules check` starts failing in any repository, a cycle appears, or a main
checkout is dirty from something you didn't cause. Let running subagents finish or sweep their worktrees first. Continuing would compound a problem you
can't see the shape of.

### 8. Release the lease and confirm the end state

**Release the lease on every exit path.** Every path reaches this step: whether the wave drained, a ticket parked, the run
halted or an error stopped it, wait until every running ticket subagent has returned (or been
stopped and its worktree swept), then run:

```bash
flight-rules mission lease release <scope> <id>
```

Never release while a ticket subagent is still running: the lease is what keeps `worktree
prune` and other sessions off its worktree. A lease you fail to release locks the scope for
its 10-minute TTL. Steps 9 and 10 run after the release.

Then, when the wave is drained, confirm with read-only commands, in the clone of every involved repository, that its main checkout is clean and still on the
base branch recorded in step 2 (`git status --porcelain` is empty), and that `flight-rules worktree list` shows no worktree left for this wave. Never check a base branch out to fix this; report it instead. No main checkout left its base branch, because every ticket's branch lived in its own worktree.

### 9. Review hand-off

Run this when the run is blocked on merges: everything in wave 0 is in-review (step 4), or the wave you just drained left open PRs. It asks for review and nothing more. It never merges and never starts the next wave.

For an epic:

```bash
flight-rules epic review-plan <node>
```

For an initiative:

```bash
flight-rules initiative review-plan <node>
```

Use `initiative review-plan` for an initiative, never a loop of `epic review-plan` calls. It plans across every child epic, so dependencies between epics are kept and the simple/complex rule is applied once to the whole set of PRs you are blocked on. Per-epic plans would lose cross-epic waves and apply the size trigger to each epic separately.

Read `route`, `reasons`, `missing`, `blocked` and `unblocksOnMerge`. Each `blocked` entry carries a `pr` (`number`, `url`, `headRefName`, `baseRefName`), or `null` when no open PR matched the ticket. If a `blocked` entry has `pr: null`, skip it and list it in the report instead of failing.

The route is `incomplete` if any blocked ticket has no open PR. Otherwise it is `complex` if the PR set spans more than one wave, if any PR's base is not the default branch, or if it has more than 4 PRs, and `simple` if none of those hold.

- **`incomplete`:** report the tickets in `missing` as "in review with no open PR found" and stop routing. Request nothing until those PRs exist.
- **`simple`:** ask the human once, for the whole set, which reviewer logins to request, as step 5 describes. Nothing is requested before they answer. Then, for each blocked PR that has a `pr`:

  ```bash
  flight-rules --repository <owner/repo> pr request-review <number> --reviewer <login>
  ```

  Name the ticket's repository in `--repository`, and run it from that repository's clone root. Pass `--reviewer` once per login. Record `requested` and `failed` for each PR. If a call exits non-zero, carry on with the remaining PRs and logins, then list every failed login and its PR in the report. Never fall back to raw `gh pr edit`.
- **`complex`:** show the `reasons` and the ordered PR list from `blocked` and, in the same step, ask the human which reviewer logins to request for each PR, in wave order. Then request them with the same `pr request-review` command as the simple path, or stop, as they choose.

### 10. Report

Give the user, in this order:

- **The node** — epic or initiative, id and title, and which you resolved it as. For an initiative, the in-flight epic and how it was picked, and any second epic you opened with the outside block that justified it.
- **Wave size** — how many tickets were startable, out of how many open.
- **Per ticket, one line each**: id, outcome, iterations used, PR URL.
- **Parked tickets** — for each, why it parked, the park branch holding the work, and the verifier's final evidence.
- **Every `charterConcerns` and `openQuestions`** raised across every ticket, verbatim and unanswered. Tickets' `openQuestions` stay in the report and are not asked during the wave.
- **Cross-epic edges** — every entry in `crossEpicEdges`, with its justification or "no justification recorded".
- **What unblocks on merge** — read `waves[1]` from the plan and name those tickets. This is what the user gets by reviewing, and it is the reason to stop here rather than push on.
- **Review routing** — the block from step 9: the route taken (`simple`, `complex` or `incomplete`), reasons, per-PR request results, every failed login with its PR, and tickets in review with no open PR found.
- **Worktree prune** — what `flight-rules worktree prune` forgot or swept in each repository in preflight, or that it found nothing.
- **The next step, plainly:** review and merge these PRs, then run this skill again on the same id.

## Guardrails

- **One wave per invocation.** Never re-plan and continue after draining. The user merges, then re-invokes.
- **Never work a ticket outside `waves[0]`.** Later waves are blocked by construction.
- **One epic in flight.** On an initiative, work only the in-flight epic's tickets. Open a second epic only when the first is fully blocked on something outside the factory's control, and say so.
- **Never re-drive a ticket that is in-progress or in-review.** It already has a branch, and probably a PR.
- **Never merge.** This skill opens PRs and stops, exactly as `execute-work` does. Only `orchestrate` merges, and only through `flight-rules pr merge`.
- **The review hand-off requests review only.** It never merges, never starts the next wave, and requests nothing without the human's confirmation. Blocked tickets with no matching PR are reported, not guessed, and a failed review request never stops the rest of the set.
- **Never start without an explicit go-ahead** from step 5, shown with the wave plan and asked in the same step.
- **Hold the scope lease for the whole drain.** Take it with `flight-rules mission lease acquire <scope> <id>` before the first dispatch, stop if another session holds it, and release it with `flight-rules mission lease release <scope> <id>` on every exit path after every ticket subagent has returned. Never use `mission start`; it arms the Stop hook past the wave boundary.
- **Each ticket runs in its own repository's clone,** wherever this session was launched, and its `flight-rules pr` commands name that repository with `--repository`. A missing or ambiguous clone is a `human` question; never clone one.
- **`flight-rules worktree prune` runs in each repository's preflight, before any dispatch.**
- **Never run more than `maxTicketsInFlight` ticket subagents at once**, and never two for the same ticket.
- **Never check out a branch, merge or fast-forward the base in any main checkout.** Every ticket's branch lives in a worktree created by `flight-rules worktree add --mission <scope> <id>`.
- **Never build the ticket yourself.** If `execute-work` parks a ticket, that is the outcome. Picking up the implementation by hand removes the verifier from the loop, which is the only independent check in the pipeline.
- **All git and tracker mutations go through `flight-rules`.** Read-only inspection with plain `git` is fine.
- **Every dropped, parked, or skipped ticket reaches the user.** A wave report that mentions only successes is a false report.

## Error handling

- **Id resolves to neither an epic nor an initiative** → stop and ask. Don't guess at the level.
- **Id is a ticket** → point at `/execute-work` and stop.
- **Cycle detected** → stop, show the cycle, send the user to `/break-down-work`. Never pick an arbitrary entry point.
- **Another session holds the scope lease** → stop before any dispatch, name the holder `mission lease acquire` reported, and tell the user to wait for it to expire or stop that session.
- **Dirty main checkout at preflight** → stop before any mutation. Report the repository and the dirty paths and ask the user to commit or stash.
- **`flight-rules check` fails** in any repository → stop and show the report.
- **A repository has no single clone, or a ticket's repository is unset in a mixed scope** → ask a `human` question as step 5 says before the go-ahead, work nothing in it, and never clone.
- **`repo` missing from config and no ticket names a repository** → settle it now, before the first ticket. Confirm the value with the user and write it into the config file.
- **Nothing startable** → not an error. Report which of the three causes applies. When everything in wave 0 is in-review, run the review hand-off (step 9) first, then stop.
- **A ticket parks** → record it, sweep its worktree per step 7, continue with the other tickets.
- **Context is running short mid-wave** → stop dispatching, let the running ticket subagents finish, release the lease (step 8), and report exactly which tickets were not attempted so the user can re-invoke for the remainder.

## What Good Looks Like

- Exactly the tickets in `waves[0]` that were in the to-do status got worked — no more, no fewer. On an initiative, only the in-flight epic's tickets, unless the report names the outside block that opened a second epic.
- Every PR's diff contains only its own ticket's commits. No accidental stacking.
- The tracker shows each worked ticket in in-review, each parked ticket in in-progress.
- Up to `maxTicketsInFlight` tickets built at once, each in its own worktree.
- Every involved repository's main checkout is clean and on its base branch, and no worktree for this wave is left.
- The scope lease was acquired before the first dispatch and released after the last ticket subagent returned, on every exit path, and `worktree prune` ran in each repository's preflight with its result reported.
- The report names every parked ticket and its park branch.
- No PR was merged, and no ticket outside wave 0 was touched.
- The user knows what merging unblocks, and that re-invoking is how they get it.
