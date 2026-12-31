---
name: orchestrate
description: "Runs an epic or initiative to the end. It starts a mission, then loops on flight-rules mission status, and resumes from the stored go-ahead after compaction or in a new session. Each pass builds startable tickets in parallel ticket subagents, each in its own worktree and up to maxTicketsInFlight at once, fixes blocked PRs with remediate-review, merges ready PRs through flight-rules pr merge, and closes merged tickets. Merges only where the repository's merge policy allows it, shows its plan with the go-ahead question, and asks each other question as soon as it comes up while the tickets that do not depend on it keep moving. Use when you want an agent to carry a whole epic or initiative from to-do to merged without a human saying keep going."
---

# Orchestrate

You are handed an **epic or initiative id**. You hand back a finished mission, or the
exact list of what only a person can unblock, and a report of every ticket's outcome.

This skill is a driver, not a builder. A ticket subagent builds each ticket with
`execute-work`, and `remediate-review` fixes each PR. `flight-rules mission status` decides
what to do next.
You act on what it says, and you decide nothing else.

**The hard rule: keep going until `mission status` says `complete`, or only human items
remain and no question is open. Merge only through `flight-rules pr merge`.** You never
ask "shall I continue?" between actions; a question that needs a person goes through
step 6. You never merge with any other command. You never pass `--admin`. The
merge policy file on the default branch of the ticket's repository is the only merge
authority. The one exception is a held mission: while `run.held` is set, start nothing new
and end the turn with the mission still started (step 4, "A held mission").

**The run survives compaction.** The go-ahead, the trusted review logins, the base branch of each
repository, the subset and the settled items live with the mission, not in this conversation.
`flight-rules mission status` returns them as its `run` field. Whenever you are unsure of
them, such as after the host compacts the context or in a resumed session, re-read
`mission status` and take them from `run`. Never ask for the go-ahead again while `run`
is set. The questions asked and not yet answered are kept the same way, in
`flight-rules mission question list <scope> <id>` (step 6).

**Terminal state:** `flight-rules mission stop <scope> <id>` has run, every involved
repository's main checkout is clean and on its base branch, and no mission worktrees are
left. The user holds a report they can act on.

## Orchestration context

Read `flight-rules doc orchestration-interface`, `flight-rules doc native-orchestration`,
`flight-rules doc merge-policy` and `flight-rules doc mission-status`. This is a
caller-level driver. It builds tickets in parallel and runs `remediate-review` and other
sibling skills in the current session.

Each ticket is built by a **ticket subagent**: a general subagent, not a registered agent,
that loads the `execute-work` skill. It exists for isolation and concurrency: its own
worktree, its own context, and a place for tickets to run side by side. Before each
dispatch, initialize the ticket's distinct run ID and task ID and attempt 1 here, and put
them in the brief. A ticket subagent sits two levels below you, because it dispatches its
own implementer and verifier. If the host cannot nest that deep, stop and say so before the
go-ahead. The number of ticket subagents running at once is bounded by `maxTicketsInFlight`
(default 3; set with `flight-rules config set maxTicketsInFlight <n>`). That is the
explicit caller bound the orchestration docs ask for when the host does not expose its
capacity. Never exceed it, and never exceed what the host reports.

Ticket subagents and sibling skills always run with human questions disabled. One that
asks pauses this whole skill, and in the SDK runtime a sibling's ask fails its parent. Only
this skill asks.

Human questions need invocation-level `allowHumanQuestions: true` and an available `ask`.
Otherwise keep the questions and return them as `QUESTIONS_DISABLED` or
`QUESTIONS_UNAVAILABLE` at a decision boundary. Do not prompt or infer approval. When opted
in, step 6 says how to ask and wait; reuse answers that already authorize the work.

## Preconditions

- You are handed an **epic id** or an **initiative id**.
- **A mission can span repositories.** A ticket's repository is its own `repository` field,
  or config `repo` when no ticket in the mission names a different one. `mission status`
  resolves it and reports `repository` and `clonePath` on every item. In a mixed mission an
  unset ticket is a `human` item (`repository-unset`), never a guess. A mission whose
  tickets name no repository has one repository, config `repo`, and runs as it always did.
- **Mission and ticket commands run from the launch directory**, wherever it is: `mission start`,
  `mission status`, `mission settle` and `mission stop` need no repository. When the launch
  directory's config resolves no tracker and the mission has one repository, they run from
  that repository's clone instead. Every
  repository-specific command (the preflight `check`, the clean check, `worktree prune`,
  `worktree add`, `worktree list`, `worktree remove`, `worktree sweep`) runs from the
  **clone root of the ticket's repository**, even when the session started elsewhere. Find
  the clone with:

  ```bash
  flight-rules repository locate <owner/repo>
  ```

  It prints `status` (`found`, `missing` or `ambiguous`) and the matching `paths`. Only
  `found` names a clone, and its single path is the clone root. A missing or ambiguous clone
  is a `human` question; never clone it, and never pick one of several paths yourself. Give
  sibling skills the clone root or worktree path they work in.
- **Pull request commands name the ticket's repository.** Every `flight-rules pr` command
  takes the global `--repository <owner/repo>` option before `pr`, and runs with the
  ticket's worktree as its working directory. A ticket with no worktree (a merge, or a
  `wait` item) uses its clone root. Plain `gh pr checks` and `gh run view` run from that
  same directory, because `gh` infers the repository from it. For example:

  ```bash
  flight-rules --repository <owner/repo> pr merge-status <number>
  ```

  Every `flight-rules pr` command carries it, and the examples below show it.
- **Tracker configuration resolves the same from every clone.** `ticket ...`, `config
  show`, `config set` and `mission ...` commands run from the launch directory, and the
  tracker repository for a ticket URL or `--closes` comes from that directory's config.
  `worktree add --mission`, `pr create --ticket-id` and `pr merge --ticket-id` run in a
  clone and read the tracker there, so every clone must resolve the same tracker as the
  directory tracker commands run from. Step 2 compares them. In a single-repository mission
  whose launch directory resolves no tracker, that directory is the clone and no user-scope
  config is needed. User-scope or aligned config is needed only when clones resolve
  differently in a multi-repository mission, or when a clone differs from a launch
  directory that resolves a tracker.
- **Every involved repository's main checkout is clean.** Checked once per repository, in
  step 2, before any mutation. From then on this skill never checks out a branch, merges or
  fast-forwards in any main checkout; a base branch only changes through `git fetch`. All
  branch work happens in worktrees.
- Before the first repository or tracker mutation, run `flight-rules check --workflow orchestrate`
  in each repository's clone and require `"ok": true`. Resolve failed required checks before
  continuing.
- Every ticket has a repository, or the mission is single-repository. Settle it now, not on
  ticket four.

## The ticket subagent

`execute-wave` uses this same brief. Dispatch one general subagent per ticket in the
background, with this brief and nothing inherited from this session's transcript:

- the **ticket id**, the **run ID** and **task ID**, attempt 1, and the ticket's
  **repository** (`owner/repo`), the **clone root** of that repository and the **base branch**
  of that repository as a bare name;
- the **mission scope and id**, and the **clone root** for the one command that runs there;
- "Read the ticket, choose the branch type and a kebab description as `execute-work` step 4
  would, and run this first, from the clone root:

  ```bash
  flight-rules worktree add <ticket> --type <type> --scope <ticket> --description <slug> --base <base> --mission <scope> <id>
  ```

  It prints one JSON line with the worktree `path` and `branch`.";
- "Load `execute-work` and run it in that worktree: the run's repository root and working
  directory are the `path`, the repository is the one in this brief, the base is
  `origin/<base>` as its `--from` value, and human questions are disabled: never call
  `ask_human`, and never publish anything meant to draw an answer. Evidence is published
  for the record only. It may call `remember`, because a note draws no answer. It may call
  `report_issue`, because a report draws no answer either. In the
  worktree the branch already exists, so its branch step is a no-op. Run every
  `flight-rules pr` command from the worktree with `--repository <owner/repo>` for that
  repository.";
- "Dispatch your implementer and verifier in the foreground and wait for each to finish
  before you continue. Never dispatch them in the background.";
- "Never run git in any repository's main checkout. Every git command runs with the worktree
  `path` as its working directory. Do not remove the worktree; the orchestrator does that once
  the PR is open.";
- "Return `execute-work`'s report unchanged, plus the worktree `path` and `branch`."

## Process

You MUST create a todo per step and complete them in order.

### 1. Resolve the scope

If the user said "epic" or "initiative", take them at their word. Otherwise resolve a
bare id or link:

```bash
flight-rules epic get <id>
```

If that fails, try:

```bash
flight-rules initiative get <id>
```

On a GitHub tracker an issue number and a Project number can be the same integer. There,
try both, and if both resolve, ask which one the user meant before step 3.

State which one you resolved it as. If the id is a **ticket**, stop and point the user at
`/execute-work`. This skill does not drive single tickets.

### 2. Preflight, once per repository

Read the repositories in scope first. This command only reads, and runs from the launch directory:

```bash
flight-rules mission status <scope> <id>
```

The repositories in scope are the entries of its `repositories` summary, which carries
each one's `clonePath`, and the `repository` of every item. Name them to the user. A
mission whose tickets name no repository has one, config `repo`, and the rest of this step
runs once.

For each repository, find its clone with `flight-rules repository locate <owner/repo>`
(Preconditions). `missing` and `ambiguous` are not clones: ask a `human` question by step 6
naming the repository, the status and its `paths` or `reason`, and clone nothing. Items reporting
`repository-no-clone`, `repository-ambiguous-clone` or `repository-unset` are `human`
items and get the same question. Step 6 asks each one straight away and shows the
repositories and tickets it affects, while the preflight of the other repositories carries
on. They are still answered before the go-ahead in step 3, which cannot name a base for a
repository with no clone. Their tickets stay `human` items until the user answers, and the
go-ahead may go ahead without them when the user says so.

Then, for each repository that has a single clone, run these from that clone, one
repository at a time:

```bash
flight-rules check --workflow orchestrate
```

Confirm its main checkout is clean (`git status --porcelain` is empty; read-only `git` is
fine).

Compare its tracker configuration with the directory tracker commands run from. Run this
in the clone and in that directory (the launch directory, or the clone itself when the
launch directory resolves no tracker in a single-repository mission):

```bash
flight-rules config show
```

Compare `tracker`, the tracker `repo` (GitHub), `jiraHost` and the status names. Any
difference is a `human` question, asked by step 6 straight away and answered before the
go-ahead: move the tracker config to user scope, or align it. The question shows the
repositories and settings that differ. A single-repository mission whose launch directory
resolves no tracker compares the clone with itself, so it never raises this question.

The CLI moves tickets itself: `worktree add` moves a
ticket to `inProgressStatus`, `pr create` to `inReviewStatus`, and a merge to
`verificationStatus` when that optional key is set, otherwise to `doneStatus` or the
first offered status named done, closed, resolved or complete. Never set
`verificationStatus` or `doneStatus` on your own; they are the board owner's choice.

Then forget and sweep worktrees a crashed session left behind in that repository, before
any dispatch:

```bash
flight-rules worktree prune
```

It prints one JSON line. It only sweeps worktrees whose mission lease is missing or
expired, so it never touches live work. Report what it forgot or swept, per repository, in
the final report.

**Pick each repository's base branch.** Read the branch its main checkout is on and keep
its bare name. Every ticket of that repository branches from `origin/<base>`, which
`flight-rules worktree add` fetches itself. The run stores the bare base names; `origin/<base>` appears only
in `--from` and merge arguments. They are stored with the go-ahead in step 3. If a base is
not that repository's default branch, say so and confirm it as part of that go-ahead, not
before. A resumed run already has approved bases in `run.goAhead.bases` (keyed by
the lowercased `owner/repo`, matched case-insensitively) and `run.goAhead.baseBranch`, so it never asks about a base again.

Read the merge policy rules from `flight-rules doc merge-policy`. The `repositories`
summary gives each repository's `policyMode`. Check a pull request's decision with:

```bash
flight-rules --repository <owner/repo> pr merge-status <number>
```

For each repository, say plainly whether its policy lets you merge. With `mode: "never"`
or no policy file, every PR in that repository becomes a human item, and the user should
know that before the go-ahead.

### 3. Read the mission and confirm

```bash
flight-rules mission status <scope> <id>
```

Here `<scope>` is `epic` or `initiative`.

**A held run waits.** If `run.held` is set, a person has paused the mission. This holds
for every status read, the one in step 2 included, and it comes before a resume or a
request for a fresh go-ahead: say who held it (`run.held.by`, when known) and since when
(`run.held.at`), and follow "A held mission" in step 4. Run no preflight, resume, prune,
sweep or `mission start` until it is unheld.

**Resume when a run is stored.** If `run` is not `null`, a person already gave the
go-ahead for this scope. Resume it instead of asking again, unless the
user asked for a fresh start. Say so in your first message: you are resuming, when the
go-ahead was given, the trusted logins, the base of each repository, the subset and how many
items are settled. Then run, as its own bare command:

```bash
flight-rules mission start <scope> <id> --resume
```

Take each repository's base from `run.goAhead.bases`, then `run.goAhead.baseBranch`, then
the branch its main checkout is on when both are empty. Run the preflight in step 2 for
every repository in scope, confirm each main checkout is clean, collect the recorded
questions as step 6 says, and go to step 4. Never
check a base out to do this; a main checkout stays where it is. A resume never widens the go-ahead. Worktrees from the earlier
session can still exist: `flight-rules worktree list` shows them, run from each repository's clone. Before dispatching
anything, sweep or settle every ticket worktree the earlier session left with
`flight-rules worktree sweep --ticket <ticket>`, run from that ticket's clone root. Never treat one as a running subagent: no
subagent of this session owns it, and the sweep parks any unfinished work. Report what it
parked. The `remediate` and `behind` routes below recreate the worktrees they need. If the user wants more tickets or more trusted logins, ask for
a new go-ahead below; a new `mission start` replaces the stored run and its settled items.

Otherwise, show the counts, the `next` actions, the
`epicInFlight`, the policy mode and every warning. A non-empty `cycles` list is a
breakdown bug: stop, show it, and send the user to `/break-down-work`. Every
`crossEpicEdges` entry goes in the report.

Ask for **one go-ahead covering the whole scope**. Name the review logins whose threads
`remediate-review` may fix: the policy's `reviewer` from `pr merge-status`, plus any the user
adds. Only the logins the user confirms here count as trusted. A bare login such as
`review-bot` trusts the user and the bot of that name, however the host spells the bot;
`review-bot[bot]` trusts only the bot. Name the base branch of each
repository from step 2. It covers every build, remediation,
merge and close until the mission completes. Past five startable tickets, make the cost
explicit. Each ticket runs an implement/verify loop of up to three iterations with two
agents per iteration, and up to `maxTicketsInFlight` tickets run at the same time, so
spend and pull requests for review arrive in parallel. Each ticket's transcript stays in
its ticket subagent; this session holds only each ticket's report. Offer to work a subset.

**Show the plan and ask in the same step.** Write the mission plan as a markdown file in a
temporary folder, never in a checkout. It holds:

- the tickets, with their titles;
- their order, as a Mermaid `flowchart` of what blocks what;
- each repository, with its base branch and whether its merge policy lets this skill merge;
- the review logins to trust.

Publish it, and ask for the go-ahead with it attached in the same step, by the route order
in `flight-rules doc human-interaction`. That order applies here too, although the mission
has not started: nothing on the host redirects this question yet, so do not skip to the
host's question mechanism because no mission is running. Check pinned comments with the
answer. Write the question itself as that doc says: the short question first, then a blank
line and a few bullets on what the go-ahead covers.

Beside the plan file, in the same temporary folder, write a key file with one fact per line
and nothing else: no titles, order, times or current status. Its lines are:

- `skill orchestrate`
- `ticket <id> <owner/repo>` for each ticket in the plan, with the repository it belongs to
- `repository <owner/repo> base <branch> merge <yes|no>` for each repository
- `trust <login>` for each review login

Write repository names and logins in lower case. The digest is the first 16 hex digits of
the sha256 of the sorted, de-duplicated lines, so an unchanged plan made again gives the same
digest, and a changed ticket, repository, base, merge rule or login gives another one:

```bash
LC_ALL=C sort -u "<key file>" | shasum -a 256 | cut -c1-16
```

Use `sha256sum` in place of `shasum -a 256` where `shasum` is missing. When the key file is
missing or empty, or the output is not 16 hex digits, fix that first: such a digest would be
the same for every plan, so never record or collect a go-ahead with it.

Record the question with `mission question add`, without `--ticket` (step 6), and set
`--asks` to exactly `orchestrate go-ahead, plan <digest>, <N> tickets`, where `<N>` is the
number of tickets in the plan. That text stays short for a plan of any size. To collect a
recorded go-ahead, make the key file and digest again from the current plan the same way, and
collect it only when its whole `asks` text equals the text just built. Any other open
go-ahead for the whole mission, whether from another skill, for another plan or recorded
without a digest, is dropped as step 6 says, without applying its answer, and the go-ahead
is asked again with the current plan attached. A changed plan is a different question, so
this does not ask the same question twice. A question for the whole mission that is not a
go-ahead is not dropped by this rule. Wait for the answer inside the turn, as step 6 says.
With `allowHumanQuestions` false, publish nothing and return the go-ahead question as
`QUESTIONS_DISABLED`.

Never start without that go-ahead. Then record it and announce the mission, with one
`--trust` per confirmed login, the base branches from step 2, and `--subset` only when the
user chose a subset. With one repository pass its bare base branch:

```bash
flight-rules mission start <scope> <id> --trust <login> --base <base branch> --subset <id>,<id>
```

With several repositories pass one `--base <owner/repo>=<base branch>` per repository, so
each repository branches from its own base:

```bash
flight-rules mission start <scope> <id> --trust <login> --base <owner/repo>=<base branch> --base <owner/repo>=<base branch> --subset <id>,<id>
```

Run it as its own command, with the options after the id: no pipe, no redirection,
nothing chained before or after it. Hosts learn that a mission started from this exact command, so a wrapped
form such as `... 2>&1 | tail -3` hides the mission from them. It prints little; read its
output directly.

The mission Stop hook keeps this session going while `next` is non-empty. Every exit path
from here ends with `flight-rules mission stop <scope> <id>`, including errors.

### 4. Loop on mission status

Start every pass by collecting answers (step 6). After every action, re-read
`flight-rules mission status <scope> <id>`. If its `run` is `null`, the mission was stopped
elsewhere: go to step 7. If `run.held` is set and the status is not `complete`, the mission
is held.

**File issues as they come.** This holds in every step, a held mission included. With
`report_issue`, listed or loadable, file each issue as soon as you meet it or a ticket
subagent returns it unfiled, as `flight-rules doc issue-reports` says, and keep its
`reportId` for step 8. Merge repeats: a repeat of an issue already filed is not filed again.
Never file an issue a subagent already filed: its report lists those by `reportId`. One it
returned as refused is not sent again. When there is no tool or a report is refused, go on
and keep `not reported: <reason>` for the final report.

**A held mission.** A person pauses a mission with `flight-rules mission hold` and lifts
the pause with `flight-rules mission unhold`; this skill runs neither on its own. Check
`run.held` on every status read. While it is set:

- Close, merge, remediate and start nothing, and dispatch no ticket subagent. That covers
  every action below, `pr update-branch` and `pr rerun-review` included. A
  `remediate-review` or check-fix pass already under way finishes; start no other.
- Ticket subagents already running finish their work. Record each report as usual, remove
  or sweep its worktree as usual, and record any question it raises (step 6).
- Then end the turn. Do not wait for subagents, `wait` items or open questions inside it,
  and do not run `mission stop`. A held mission is not an exit: write no handoff and keep
  the run. The Stop hook allows the turn to end while the run is held.

A subagent's completion notification wakes a held orchestrator: record the report, clean
up the worktree, read the status again and, if it is still held, end the turn again.

**On unhold**, which is a status read with `run.held` `null` after a held one, or a message
saying the mission was unheld, first run, as its own bare command:

```bash
flight-rules mission start <scope> <id> --resume
```

It takes the scope lease again, which lapses ten minutes after the last tool call. Then
re-read `mission status`, collect answers (step 6) and carry on with this loop.
A session that has not run the preflight yet, because the mission was already held when it
started, resumes through step 2 and step 3 instead.

**Settle what this run gave up on.** `mission status` does not know what this run already
tried, so without a record an item can return to `next` forever. Settle an item when:

- its ticket parked (below);
- `remediate-review` already ran on that PR head and the same reasons came back (after any
  re-run of the review it owes, see "Re-run the review", has run and finished), or a
  `Check-Fix:` line in the branch's commit messages names a check that is failing again
  (a check-fix pass runs at most once per PR head, and a named check gets no second pass);
- `pr merge` returned `queued` or `auto-merge-enabled` for that PR head;
- a person answered its question and that leaves you nothing to do on it (step 6);
- its close failed;
- a bound in "Re-run the review" ran out, or `pr rerun-review` failed.

Settle it through the CLI, as soon as it happens, with a reason a person can act on:

```bash
flight-rules mission settle <scope> <id> <ticket> --action <action> --head <PR head sha, or none> --reason "<why>"
```

Pass the action the item reports (`wait`, `remediate`, `merge`, `close`) and the PR head
you attempted. If the item has moved on since, for example a
queued PR merged and now reports `close`, the settle fails: re-read `mission status` and
work the item as it now stands instead. The CLI records the action and PR head. An entry `holds` only while both
still match, so a new action or a new head puts the item back in `next` with its reason
kept, and you work it again. A queued PR that merges turns into a `close` item, which is
not settled. `next` names actions only, so pick tickets from the buckets: work only items
whose `excludedBy` is `null`. An item with `excludedBy: "subset"` is outside the go-ahead;
never work it. An item with `excludedBy: "settled"` is a holding settled item. One settled
for a queued or auto-merge PR counts as a `wait` item until it merges; every other one
counts as a `human` item.

Work the items in this order on each pass, because merging first unblocks the most work.
None of these actions runs while the mission is held:

1. **`close`**: when the item's reason is `epic-complete`, every ticket of the epic is done and
   the item's ticket id is the epic. Close it:

   ```bash
   flight-rules epic close <id>
   ```

   When the reason is `closed-with-stale-status`, the ticket is already closed but its status
   label still reads in progress or in review. Pick the done status from the ticket's workflow,
   such as `Done`, `Closed` or `Resolved`:

   ```bash
   flight-rules ticket transitions <id>
   flight-rules ticket status <id> --to <done status>
   ```

   On GitHub, `transitions` lists only the status labels the repo already has. If none is a done
   status, run `flight-rules ticket status <id> --to closed`, which creates and sets
   `status:closed`. Settle the item only if that call fails.

   On Jira, if no transition reaches a done status, or the call fails, settle the item.

   When the reason is `merged-pending-close`, the PR merged but the ticket has not moved past
   in review, usually because a person, the merge queue or auto-merge merged it. Run:

   ```bash
   flight-rules ticket advance <id> --event merged
   ```

   The CLI picks the status: `verificationStatus` when it is configured, otherwise
   `doneStatus` or the first done status the workflow offers. It never moves a ticket out of verification or
   back from done. On GitHub the closed status label counts as done, even where the issue
   stays open. When it prints `"outcome":"failed"` (it also exits non-zero), settle the item with its `reason`.
2. **`merge`**: the policy says the PR is ready. Run:

   ```bash
   flight-rules --repository <owner/repo> pr merge <number> --ticket-id <ticket>
   ```

   When the PR merges at once, the same call moves the ticket as `close` would and reports
   it in the `ticket` field; a `"failed"` outcome there turns into a `close` item on the
   next pass. Do not retry a `MergeBlocked` exit blindly. Re-read `mission status`, and
   treat the PR as the item it now reports. A `queued` or `auto-merge-enabled` result
   settles the PR head: GitHub finishes the merge, so never call `pr merge` on it again.
3. **`remediate`**: read the item's `reasons` first. They name what blocks the PR, and
   each reason has its own route:

   The routes below work in the ticket's worktree, never in a main checkout. Read
   the PR's `headRefName` from `flight-rules --repository <owner/repo> pr threads <number>`,
   which names it under `pullRequest`. Recreate the worktree on that branch from the
   ticket's clone root, whatever the branch is called, with the base of the ticket's
   repository; `worktree add --branch` checks out the existing branch, from its local copy
   or from `origin`, and does not cut a new one:

   ```bash
   flight-rules worktree add <ticket> --branch <headRefName> --base <base> --mission <scope> <id>
   ```

   It prints one JSON line with the worktree `path`. Run every command below with that
   `path` as its working directory, including `gh` and every `flight-rules pr` command, and run
   `flight-rules worktree remove <ticket>` from the clone root when the route is done.

   - `unresolved-threads`, `outdated-threads` or `verdict-not-approved`: invoke `remediate-review` as a sibling
     skill on the PR in that worktree, with human questions disabled. The branch is already
     checked out there at the PR head. Pass the PR's repository and the trusted reviewer
     logins from `run.goAhead.trustedLogins`, or it skips bot-authored threads. Run it at most once per PR head.
     If it replied to every thread without pushing, see "Re-run the review".
   - `behind` alone: this route needs no worktree and runs from the clone root; skip the worktree
     steps above for it. Ask GitHub to bring the PR branch up to date. GitHub makes and signs the
     merge itself, and the new head reruns CI and review. Do this at most once per PR head.

     ```bash
     flight-rules --repository <owner/repo> pr update-branch <number>
     ```

     A rejected update (the head moved, or the merge conflicts) exits non-zero with
     `status: "rejected"` and GitHub's message: settle the item, and never retry on the same
     head. An accepted update prints `status: "accepted"`; the new head shows in `mission status`
     or `pr threads` on the next pass.
   - `checks-failed`, with or without review threads: decide the check-fix pass and the
     thread pass separately, run them in that order, and settle last. Take these steps in
     order, and stop at the first one that waits or parks the item:

     1. Note the head the item reported when the route started. The once-per-head bound
        for the check-fix pass and the `remediate-review` pass, including a pass that made
        no change, is keyed to that head.
     2. Confirm the worktree's HEAD (`git rev-parse HEAD`, read-only) equals the PR's current
        head SHA, from `pr.headSha` in `mission status` or from `pr threads`. If it does not,
        bring the worktree to the PR head with
        `flight-rules git raw --reason "fetch the PR head" -- fetch origin <headRefName>` and
        `flight-rules git merge origin/<headRefName>`, then check again. If HEAD still differs,
        settle the item without running either pass.
     3. Decide the check-fix pass. Read the failing checks and their links from
        `gh pr checks <number>`, run in the worktree; this also names the checks when the
        reason detail does not. A check-fix pass covers only failing checks whose link names a GitHub Actions
        run. Note every other failing check for step 7: the review bot's check, a failed
        commit status, a third-party check, or the reason detail `merge state is
        UNSTABLE`. While `reviewer-usage-limit` is among the reasons, the review bot's
        check is not noted: the usage limit explains it, and "Re-run the review" waits it
        out.
        If no failing check qualifies, start no pass. `checks-pending` makes
        the item wait only when no failing check qualifies and no review threads are open;
        a qualifying failure still gets its pass even if `checks-pending` is reported.
     4. Read the record of earlier passes, read-only: the messages of every commit the PR
        branch adds over `origin/<base>` (`git log origin/<base>..HEAD --format=%B`).
        A `remediate-review` push can land on top of a check-fix commit, so read them
        all, not only the head commit. If any message has a `Check-Fix: <check name>` line
        naming a check that is failing again, on any head, start no pass for that check
        and note it for step 7.
     5. Run the check-fix pass for the checks that remain. Read each log read-only with
        `gh run view <run-id> --log-failed`, also in the worktree. Run `execute-work`'s remediation loop on the
        PR branch with one criterion per failing check, formatted
        `[check:<name>] <check> passes`, added the way
        `flight-rules doc review-remediation` adds `[review:<id>]` criteria. Resolve the
        repository gates as that doc's "Gates" paragraph describes, for the PR's changed
        paths and the PR's base branch. The verifier rechecks the ticket's original
        criteria, read with `flight-rules ticket get <key>`, then the `[gate:<name>]`
        criteria, then the `[check:<name>]` criteria. Push only verified fixes. Take the
        commit type by the rule in `remediate-review` step 3 (PR title prefix, then branch
        prefix, then `fix`) and commit with
        `flight-rules git commit --type <type> --scope <key>`. Its body file ends with one
        `Check-Fix: <check name>` line per fixed check; `flight-rules git commit` keeps
        that line. Reconcile the head with the PR's current head before
        `flight-rules git push`, as `flight-rules doc review-remediation` says. A pass
        that makes no change leaves its check noted for step 7. Take the head the pass pushed
        from the `head` in `flight-rules git push` output, never from a SHA recorded before the
        push: acting as the app, GitHub recreates and signs each commit.
     6. Decide the thread pass, whatever steps 3 to 5 decided. When the reasons include
        `unresolved-threads`, `outdated-threads` or `verdict-not-approved`, run `remediate-review` as in the
        route above, but only after the check-fix pass pushed or made no change and the
        worktree is clean at the PR's current head; otherwise park the item under
        "Park on failure". Without those reasons there is no thread pass.
     7. Settle last. If a pass pushed, do not settle: the new head reruns CI and review.
        If the thread pass owes a re-run of the review ("Re-run the review"), do not
        settle until that re-run has run and finished. Otherwise, if any check is noted
        from steps 3 to 5, settle the item with the head from step 1 and ask a question
        naming the PR, each noted check and the reason detail. If nothing is noted, do not
        settle.

     A check-fix pass runs at most once per PR head, even when it made no change. Once a
     `Check-Fix:` line names a check, any later failure of that check, on any head, settles
     at step 7 with a question. The `remediate-review` pass also runs at most once per PR
     head.
   - `conflicting` or `draft` with no review threads: `remediate-review` only works
     review threads, so it cannot clear these. Settle the item, and ask a question
     naming the PR and the reason.
   - `merge-state-blocked` next to other reasons: branch protection reports `BLOCKED` while
     checks run or threads stay open. Work the other reasons; it is not a question yet.
   - `reviewer-usage-limit` next to other reasons: work the other reasons first, as above.
     The usage limit is waited out under "Re-run the review", and settled
     for only at its bounds.
4. **`start`**: before each dispatch, run `flight-rules worktree list` from the ticket's clone
   root and skip any ticket that already has a worktree. Take the ticket's `repository`
   and `clonePath` from its item, and that repository's base from the go-ahead; an item
   without a clone path is a `human` item, never a `start`. Dispatch one ticket subagent per remaining `start` item, in the
   background, so this loop keeps running. `mission status` already limits the `start` items to the free slots
   under `maxTicketsInFlight` and reports the rest as `wip-limit`, so never dispatch more
   than it offers. Keep a list of the tickets whose subagents are running, and never
   dispatch a ticket that is on it. A dispatched ticket still shows as `start` until its
   subagent moves it to in progress, so after dispatching, wait until each one shows as in
   flight (or its subagent has returned) before you dispatch again. Give each subagent the
   brief in "The ticket subagent" above, with a distinct run ID and task ID, and the ticket's
   own repository, clone root and base.
5. **`wait`**: nothing to fix yet; time clears it. Read each item's reasons on every pass:
   a `reviewer-usage-limit` reason is worked as in "Re-run the review", so a reset
   that has passed is acted on while other work continues. Otherwise see step 5.
6. **`human`**: ask a question for the item. See step 6.

**Re-run the review.** Re-running the review bot's workflow run on the PR head is owed in
two cases, decided below:

```bash
flight-rules --repository <owner/repo> pr rerun-review <number>
```

It prints the run it re-ran and the attempt it started, and needs no worktree: run it, and
the `gh` commands below, from the ticket's worktree when it has one, else its clone root. It fails
with a named error when the head has no reviewer run or has reviewer runs with different
check names (runs with the same names re-run the newest), and then you settle the item
with the action it reports (`wait` or `remediate`) and its head, ask a question (step 6)
naming the PR and the error, and never retry.

Every bound below is read from GitHub, never counted in this conversation, so compaction
cannot reset it. Take the run id from the review check's link (`/actions/runs/<id>/`),
then read the run, which is the record of the re-run:

```bash
gh pr checks <number> --json name,link,completedAt
gh run view <run id> --json attempt,status,startedAt
```

`startedAt` is when the run's latest attempt started, and `status` is `completed` once
that attempt finished, whatever its conclusion. GitHub shows a new attempt late, and
`checks-pending` can lag with it, so trust `status` and `attempt`, not `checks-pending`.
Before any `pr rerun-review`, read the run, wait about two minutes, read it again, and
re-run only if it still shows the same finished attempt.
Decide in this order; the first line that applies wins:

1. `status` is not `completed`, or `pr rerun-review` printed an attempt above `attempt`:
   a re-run is running. Treat the item as a `wait` item, so step 5 waits for it and its
   fifteen-wait cap applies; at the cap, settle it with its action and head and ask a
   question. Right after `pr rerun-review`, wait before reading the run again.
2. `attempt` is 4 or more: start no re-run. Settle the item with its action and head and
   ask a question. Both cases share this cap.
3. A `reviewer-usage-limit` reason means the bot hit its Claude usage limit on this head,
   and its detail gives the reset time. Read it on `wait` and `remediate` items alike.
   Take the reset time as:
   - `resets <ISO time>`: that time.
   - `resets <text>` such as `7am (UTC)`, which has no date: the first such time after
     the review check completed (`completedAt` above), so it cannot slide forward on
     every pass. Text that is not a time of day is unknown.
   - `reset time unknown`: unknown.

   Then: an unknown reset waits in steps of about thirty minutes until three hours after
   the review check's `completedAt`, and after that settle the item and ask a question.
   A known reset that has not passed waits for it, and these waits do not count toward
   step 5's fifteen. A known reset that has passed with `startedAt` before it is due:
   run `pr rerun-review`. A known reset that has passed with `startedAt` at or after it
   means the latest attempt finished after the reset and the limit is still reported, so
   it failed, was cancelled or posted nothing: settle the item and ask a question. A
   re-run that hit the limit again brings a later reset, which waits as above.
4. No usage limit, and the thread pass owes the review a re-run: `remediate-review`
   replied to every open thread it worked with a fix or an explanation, pushed nothing,
   returned no open questions, and did not park. A pass that did anything else owes
   none, and the settle list applies as usual. The re-run is owed only while the run's
   `startedAt` is before the newest `createdAt` among the comments in the open threads of
   `flight-rules pr threads <number>` that the reviewer did not write (`authorLogin`
   differs from the policy's `reviewer`, with a trailing `[bot]` ignored on either), so
   the bot's own comments never owe one. A
   usage-limit re-run from before the replies leaves it owed, and a review that started
   after the replies is not repeated. Threads the pass resolved are no longer open and owe
   none. When it is owed, run `pr rerun-review`.
   When `startedAt` is after the newest such reply, the review has run and finished:
   settle the item as usual, because `remediate-review` already ran on that head.

With a usage limit and answered threads together, line 3 runs first, and its single
re-run serves both.

**Keep looping while ticket subagents run.** Do not wait on a subagent. Re-read
`mission status` and work the other items in the order above, so merges, closes and
remediations proceed while tickets build. A subagent's completion arrives as a
notification; collect its report then. The report is `execute-work`'s report plus the
worktree `path` and `branch`. Record the short outcome (ticket id, iterations, PR URL,
review verdict, any `charterConcerns` and `openQuestions`), drop the ticket from the
running list, and do not carry its transcript forward.

**After the PR opens, remove the worktree.** When a report shows an open PR, run:

```bash
flight-rules worktree remove <ticket>
```

Run it from the ticket's clone root. It refuses a worktree with uncommitted changes or unpushed commits and never forces. If it
refuses, run `flight-rules worktree sweep --ticket <ticket>` and report what it parked.
The `remediate`, `behind` and `checks-failed` routes recreate the worktree as above.

**Park on failure.** When a ticket subagent, `remediate-review` or a check-fix pass stops
without finishing, run `flight-rules worktree sweep --ticket <ticket>` from the ticket's
clone root. It parks
uncommitted work on a local `chore/<ticket>-park-<timestamp>` branch, keeps any branch
with unpushed commits, removes the worktree and never forces. Never push the park branch,
leave the ticket's status as it is, and keep going. Ask any `openQuestions` and any
`QUESTIONS_DISABLED` result from the subagent by step 6 instead of acting on them. Never re-drive a parked ticket in the same run.

A parked ticket stays in progress and keeps occupying one `maxTicketsInFlight` slot until a
human resumes it. When parked tickets fill the cap and nothing else can move, `wip-limit`
items are not an error. Report them under dropped or skipped items and under parked
tickets, then exit through step 7 instead of waiting or looping, unless a question is open
(step 7).

**One epic in flight.** On an initiative, work only the tickets `mission status` marks
`start`; it already restricts them to `epicInFlight`. Never open a second epic by hand.

**Halt, don't park,** when the environment becomes untrustworthy: `flight-rules check`
starts failing in any repository, a cycle appears, or a main checkout is dirty from something you did not cause.
Stop dispatching, then go to step 7, which waits for every running ticket subagent to
return. Sweep a subagent's worktree only after that subagent has returned or been stopped.

### 5. Wait

A held mission is never waited on: end the turn as "A held mission" in step 4 says, whatever
this step and step 6 say about waiting inside the turn.

When the unsettled `next` is empty but `wait` items exist, or ticket subagents are still
running with nothing else to work, or the only `next` items are `remediate` items waiting
on a re-run or a reset ("Re-run the review"), wait a bounded time (for example two
minutes), then collect answers and re-read `mission status`. Wait inside the turn, with a
timed command or the host's background wait that notifies you. Never end the turn to wait:
the Stop hook allows a stop when `next` is empty, so the mission would stall with its marker
left behind. Allow at most fifteen waits in a row without any change in the status. After
that, treat the waiting items as human items: an item at the cap gets a question by step 6.
A known usage-limit reset is the exception: wait for it in steps of at most thirty minutes
that count toward nothing, while other `wait` items and an unfinished re-run still reach
their cap. An unknown reset waits the same way until three hours after the limited check's
`completedAt`. A known reset that has passed with the latest attempt started at or after
it is settled, not waited on. Use a background wait that notifies you, and never end the
turn for either: with only a usage-limit item left, `next` is empty and the Stop hook
allows a stop. When the only thing left to wait for is an open question, step 6 says how to
wait, and the fifteen-wait cap does not apply to it.

### 6. Ask when a question comes up

This step holds the mechanics of asking, recording, collecting and waiting, and every other
step points here. `flight-rules doc human-interaction` holds the route order, the
one-route rule, how to write a question, and how to attach an artifact and read pinned
comments. Follow it; this step does not repeat it.

Questions come from a sibling's `openQuestions` or `QUESTIONS_DISABLED` result, from each
`human` item in `mission status`, and from the steps above that point here.

1. **Ask as soon as it comes up.** When questions are allowed, ask each question as soon as
   it comes up, each on its own, whatever the rest of the loop is doing. Then go on
   with the loop. Nothing that depends on the answer starts. That includes an item already
   in `next`: do not merge a pull request whose design the answer could change, but leave
   that item alone while the question is open, although `next` still names it. Work that
   does not depend on the answer carries on. Say in the question what it holds up, and
   write it so that a person who has not followed this session can answer it. The host's
   question mechanism returns the answer itself and holds up the turn, so on that route
   finish the current pass first, so that ticket subagents are running while the question
   waits. On terminal text, put the question in your message and go on with the loop;
   point 6 says how its answer arrives.
2. **Look before asking, and record after.** Before asking, list the open questions:

   ```bash
   flight-rules mission question list <scope> <id>
   ```

   When the same question about that item is already open, do not ask it again; collect it
   as in point 3. Right after asking, record the question under its id:

   ```bash
   flight-rules mission question add <scope> <id> <question-id> --route <tools|commands> --asks "<what was asked>" --ticket <ticket>
   ```

   `<question-id>` is the `questionId` that `ask_human` returned, or the id that
   `flight-rules ask` printed, and `--route` names which of the two sent it. Leave `--ticket`
   out for a question about the whole mission. The record needs no stored run, and
   `mission start` and `mission stop` leave it alone, so the next run on this id finds an
   open question instead of asking it again. The host's question mechanism and terminal
   text give no id, so there is nothing to record on those two routes. Run
   `mission question add` and `mission question close` one at a time, never in parallel with
   each other, so that no record is lost.
3. **Collect answers first on every pass.** For a question whose background wait has ended,
   read the reply as `flight-rules doc human-interaction` says for its route and apply it.
   An item that was only waiting for the answer, such as a pull request whose design was in
   question, is free again: work it as `mission status` reports it. An item the answer
   leaves you nothing to do on, such as one that still reports `human` or one at step 5's
   cap, is settled as in step 4 with the answer as the reason, so it is not asked about
   again after compaction. When the answer came before the mission started (step 2), settle
   the item right after `mission start`. Then close the record and re-read
   `mission status`:

   ```bash
   flight-rules mission question close <scope> <id> <question-id>
   ```

   A timed-out wait is no answer: start the wait again. An answer that arrives in the
   conversation counts the same; then withdraw or ignore the other copy as the doc says,
   and close the record. A question whose item has moved on, so that its answer no longer
   matters, is dropped the same way.
4. **After compaction, or in a resumed or new session,** run
   `flight-rules mission question list <scope> <id>` and handle each recorded question by
   its `route`. On the tools route, read it with `get_answer`, which finds it from any
   session, and start the background wait again if it is still open. On the commands route,
   start `flight-rules ask --wait <questionId> --session <sessionId>` again in the
   background with the recorded values; it ends at once when the answer is already there.
5. **Show what the person needs, and attach it in the same step.** For a design choice from
   a ticket's `openQuestions`, show the options side by side with a recommendation, as
   `variants` of one artifact, or on one page on the commands route. For a stuck item, show
   the evidence and what it holds up: the failing check with the relevant log lines, the
   review thread, or the blocked pull request with its reasons. Attach the artifact to the
   question as the doc says.
6. **When nothing else can move and a question is open, wait inside the turn for an
   answer.** Never end the turn: the Stop hook allows a stop in that state, so the mission
   would stall. Wait in steps of at most five minutes, because the scope lease lapses after
   ten minutes without a tool call, and collect answers and re-read `mission status` after
   each step. There is no cap on these waits, and step 5's fifteen-wait cap does not apply
   to them. Terminal text is the one exception: its answer can only arrive as the person's
   next message, so there, and only when nothing else can move, end the turn with the
   mission still started. The stored run resumes it.
7. **An answer never reopens** a parked ticket or a settled item in this run. Post the
   decision as a comment on that ticket with `flight-rules ticket comment <ticket>
   --body-file <path>`, so the next run has it, and report it.
8. **With `allowHumanQuestions` false,** send and publish nothing: keep the questions and
   return them as `QUESTIONS_DISABLED`. With no way to ask, return them as
   `QUESTIONS_UNAVAILABLE`.

**Never ask a person to do something on GitHub that you can do.** Do not ask them to
resolve a thread or confirm what a ticket already says. `remediate-review` resolves
answered non-blocking threads, outdated ones included. When a person tells you to
resolve a thread, run `flight-rules --repository <owner/repo> pr thread-resolve <number>
<thread-id> --requested`; pass `--requested` only then.

A `decide` finding, which is what an `ESCALATE` verdict reports, is the one thing a person
answers on GitHub. Ask them to reply in the decision's thread: link it, and give the
finding's options, its trade-off and the reviewer's recommendation, so that one short reply
settles it. Never post a decision for them, from any account, even when they tell you the
answer elsewhere. Do not settle the item first. When their reply is in the thread, run
`pr rerun-review` under the bounds in "Re-run the review". The reviewer records the decision
and closes the thread or turns it into a `fix`, which the next pass remediates.

A PR blocked only by policy or branch protection (`policy-never`, `merge-state-blocked`,
`hold-label`) becomes this boundary question: "merge #N to unblock M tickets." Count M from
the tickets whose `waiting-on-blocker` chain runs through that PR's ticket. Never answer it
yourself, never merge outside `flight-rules pr merge`, and never pass `--admin`.

### 7. Exit

Exit when one of these holds:

- `mission status` reports `complete`.
- Only `human`, `none` or settled items remain, and no question is open: every `human` item
  has had its question answered, or questions are disabled or unavailable and are returned
  as step 6 says.
- Parked tickets fill `maxTicketsInFlight`, only `wip-limit` items remain besides them, and
  no question is open.
- The environment is untrustworthy (step 4), even with a question open.

While a question is open the run does not exit on the second or third line: step 6 says how
to wait. At `complete`, drop the questions still open (step 6). On any other exit, leave
them recorded so the next run on this id collects them, and list them in the report.

A held mission is not an exit either: no handoff and no `mission stop` (step 4, "A held
mission").

Running short of context is not an exit. The host compacts the context and the Stop hook
keeps the session going; re-read `mission status` and continue from `run`.

Before stopping, stop dispatching and wait for every running ticket subagent to return, then
record each report. Then write the handoff and only then run the stop.

Report the issues that are left before the handoff and before any stop, by the rules of
"File issues as they come" (step 4): file each issue you met yourself and each one a ticket
subagent returned unfiled that is not filed yet.

Write the handoff with `remember` and `kind: handoff`, as `flight-rules doc mission-memory`
says. `whereThingsStand` names what merged, what is in review, and what parked and why.
`next` names the first thing the next run should do. Write it before the run can stop,
because the Stop hook removes the run itself at `complete`. Without `remember`, report
`not remembered: no remember tool` and go on. When `remember` refuses the handoff, for
example over the limit, shorten `whereThingsStand` and `next` and retry once. Then report
`not remembered: <reason>` and still run the stop.

```bash
flight-rules mission stop <scope> <id>
```

Run it as its own bare command, like `mission start`. Never chain it with anything, such as
`; git status`. The command removes the stored run itself, and the host's hook removes the
session's marker, so the Stop hook no longer acts and a later session starts with a fresh
go-ahead. Check that its output lists the run under `cleared`. It leaves the recorded
questions alone.

`mission stop` also sweeps this mission's worktrees in every repository it recorded, which
is why no subagent may still be running. A subagent that never returns is reported and
stopped before its worktree is swept. Then confirm the end state with read-only commands,
in the clone of every involved repository: `git status --porcelain` is empty, the main
checkout is still on that repository's base branch, and `flight-rules worktree list` shows
no worktree for this mission. Do not check out a base branch; if a main checkout is not on
its base, report that instead of fixing it.

### 8. Report

Give the user, in this order:

- **The scope**: epic or initiative, id and title, and which you resolved it as, and whether this run resumed a stored go-ahead.
- **The outcome**: `complete`, or why you stopped.
- **Per ticket, one line each**: id, outcome (built, remediated, merged, closed), iterations used, PR URL.
- **Parked tickets**: why each parked, the park branch holding the work, and the verifier's final evidence.
- **Dropped or skipped items**: every ticket you did not work, with its reason.
- **Unanswered questions**: every question still open, verbatim, with the id it is recorded under, including boundary questions of the form "merge #N to unblock M tickets", and every question returned as `QUESTIONS_DISABLED` or `QUESTIONS_UNAVAILABLE`.
- **Every `charterConcerns` and `openQuestions`** a sibling raised, verbatim.
- **Cross-epic edges**: every `crossEpicEdges` entry, with its justification or "no justification recorded".
- **Handoff**: the saved `noteId`, or the `not remembered: <reason>` line.
- **Issues**: every report filed, listed by `reportId`, by this session or a ticket subagent, and each issue not filed, with its summary and its `not reported: <reason>` line.
- **Merges**: each PR merged, its method and its result (`merged`, `queued` or `auto-merge-enabled`).
- **Worktree prune**: what `flight-rules worktree prune` forgot or swept in each repository in preflight, or that it found nothing.
- **The next step, plainly**: the questions to answer or PRs to merge, then run this skill again on the same id.

Show the report: publish it as made for the person to look at, with no question attached, and also give it in the conversation. With questions disabled, publish nothing and return the report as today.

## Guardrails

- **Merge only through `flight-rules pr merge`.** Never use `gh pr merge`, never pass `--admin`, and never edit the merge policy.
- **The policy on the default branch of the ticket's repository is the only merge authority.** A blocked merge becomes a human question, never a bypass.
- **Never start without the go-ahead** from step 3, and never ask for another between actions or after compaction. A stored `run` is the go-ahead.
- **A resume never widens the go-ahead.** More tickets or more trusted logins need a new go-ahead and a new `mission start`.
- **Every exit path runs `flight-rules mission stop <scope> <id>`.**
- **Every exit path writes a handoff with `remember` first.** The error exits too.
- **A held mission starts nothing.** While `run.held` is set, close, merge, remediate, start and dispatch nothing, and run no `mission stop`.
- **`mission start` and `mission stop` run as bare commands.** No pipe, redirection or chained command; hosts read the exact command. Options go after the id.
- **Ticket subagents and siblings run with questions disabled.** Only this skill asks, and it asks by step 6, as soon as a question comes up.
- **Never ask a question that is already open,** also after compaction or in a resumed session. A go-ahead for a changed plan is a different question. Record each question with `mission question add` and look in `mission question list` first.
- **Never end the turn while a mission runs**, except after `flight-rules mission stop <scope> <id>`, on the terminal-text route as step 6 says, or while the mission is held (step 4). An open question is waited for inside the turn, unless the mission is held. Never run `mission stop` while a ticket subagent is running.
- **Never run more than `maxTicketsInFlight` ticket subagents at once**, and never two for the same ticket.
- **Never check out a branch, merge or fast-forward the base in any main checkout.** It only gets fetched. Every branch lives in a worktree created by `flight-rules worktree add`.
- **Each ticket runs in its own repository's clone,** wherever this session was launched. Repository commands run from that clone root or the ticket's worktree, and every `flight-rules pr` command takes `--repository <owner/repo>`. A missing or ambiguous clone is a `human` question; never clone one.
- **`flight-rules worktree prune` runs in each repository's preflight, before any dispatch,** and its result goes in the report.
- **Every `flight-rules worktree add` passes `--mission <scope> <id>`.** Without it `worktree sweep --mission` and `worktree prune` never find the worktree.
- **One epic in flight.** Never open a second epic by hand.
- **Never build or fix the ticket yourself.** A parked ticket is the outcome. Hand-built work removes the verifier from the loop.
- **Never re-drive a parked ticket** in the same run. It keeps its `maxTicketsInFlight` slot until a human resumes it; `wip-limit` items behind parked tickets are reported, not waited on.
- **Never run `mission stop` while a ticket subagent is running.** Wait for each to return first.
- **Re-run the review only through `flight-rules pr rerun-review`,** never while
  the run is unfinished, never after it failed, and only within the bounds of
  "Re-run the review".
- **Never force-push**, and never retry a rejected push on the same head.
- **All git and tracker mutations go through `flight-rules`.** Read-only inspection with plain `git` is fine.
- **Every dropped, parked or skipped item reaches the user.** A report that mentions only successes is a false report.

## Error handling

- **Id resolves to neither an epic nor an initiative**: stop and ask. Do not guess the level.
- **Id is a ticket**: point at `/execute-work` and stop.
- **Cycle in `mission status`**: stop, show the cycle, send the user to `/break-down-work`. Once a mission has started, write a handoff with `remember`, then run `flight-rules mission stop <scope> <id>`.
- **Dirty main checkout at preflight**: stop before any mutation and report the repository and the dirty paths.
- **`flight-rules check` fails** in any repository: stop and show the report.
- **A repository has no single clone, or a ticket's repository is unset in a mixed mission**: ask a `human` question by step 6 straight away, answered before the go-ahead, and never clone it.
- **`repo` missing from config and no ticket names a repository**: settle it before the first ticket.
- **`mission status` warns that PR signals were unavailable**: items wait on `merge-state-unknown`. Wait and re-read, then report the warning.
- **`pr merge` exits with `MergeBlocked`**: re-read `mission status`; do not retry in a loop.
- **`worktree add --branch` fails** (the branch is gone from `origin` and local): settle the item and ask a question naming the PR.
- **A `remediate` item has no route that can clear it** (`conflicting` or `draft`, or
  `checks-failed` with a check no pass can fix, such as one that failed again after its
  check-fix pass, the review bot's check, or a check with no Actions run; a usage
  limit is not one, see "Re-run the review"): work any open review threads first, then
  settle it and ask a question naming the PR and its reasons.
- **`pr rerun-review` fails**: settle the item with the action it reports and its head,
  ask a question naming the PR and the error, and do not retry.
- **A sibling returns `QUESTIONS_DISABLED`**: ask its question by step 6 and continue with other work.
- **Any error that stops a started mission**: write the handoff with `remember` before `flight-rules mission stop <scope> <id>`, as step 7 says.
- **Any stop, before or after the mission starts**: report the issues first, as step 7 says.
- **Parked tickets fill the cap**: not an error. Report the `wip-limit` items and the parked tickets, then exit once no question is open.
- **A ticket parks**: record it, sweep its worktree with `flight-rules worktree sweep --ticket <ticket>`, continue.
- **A ticket subagent never reports**: it keeps counting toward the cap. Say so in the report, stop it and then sweep its worktree at exit, and do not start a second subagent for that ticket.
- **The host cannot nest a ticket subagent's implementer and verifier**: stop before the go-ahead and report the depth failure with its remedy.

## What Good Looks Like

- The mission ended with `flight-rules mission stop <scope> <id>`, whatever way the run ended.
- `worktree prune` ran in each repository's preflight and the report says what it forgot or swept.
- Every merge went through `flight-rules pr merge` with the ticket's `--repository`, under that repository's policy, with no `--admin`.
- Merged tickets are closed, and later tickets started without a human saying keep going.
- Each question reached the person as soon as it came up, once, with the plan, the options or the evidence behind it, while the tickets that did not depend on it kept moving.
- The go-ahead showed the plan, and the final report was shown with no question.
- A question was never asked twice while it was open, and the run waited inside the turn for an answer instead of ending its turn.
- Every ticket was built in its own repository's clone, and every PR's diff contains only its own ticket's commits.
- Up to `maxTicketsInFlight` tickets built at once, with merging and remediation continuing meanwhile.
- Every involved repository's main checkout is clean and on its base branch, and no mission worktrees are left.
- The report names every parked ticket, every unanswered question and every merge.
