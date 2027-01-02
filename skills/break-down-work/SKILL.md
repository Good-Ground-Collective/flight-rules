---
name: break-down-work
description: "Decomposes a merged RFC (or a tracker node) one altitude down into code-grounded, right-sized deliverables, emitted as linked tracker issues. Reads the work's size to pick the target altitude and analysis depth, grounds the breakdown in real code via a parallel research fan-out, and writes each child as a layered-body artifact. Runs exactly one altitude-hop per invocation. Use after an RFC is merged, or to break an emitted epic into tickets."
---

# Break Down Work

The stage after the RFC. It takes a piece of work at one altitude and produces the next altitude **down** as linked, code-grounded tracker nodes an execution agent (or a human) can pick up. It is a **staff engineer working tightly with a PM**: it reads the "what and why," investigates the real codebase, and turns it into buildable deliverables.

**One skill, one altitude-hop per invocation.** It is invoked repeatedly, walking the tree down:

- **initiative → epics** — survey-depth, cross-repo shape. Create the initiative (a GitHub Project on GitHub) and its epics, then **stop**.
- **epic → tickets** — deep, executable-grade analysis. Create tickets a standard-tier agent can build, and wire their dependencies.
- **ticket** — no decomposition; run the deep pass directly and emit one executable ticket.

The epic→ticket hop **is** the deep pass — there is no separate "ticket → plan" altitude. See the Calling Model below.

## Terminal state

The output is **nodes in the task tracker** (GitHub/Jira), linked natively, not a document. Every emitted node is a layered-body artifact. Run `flight-rules doc layered-body-format` and read the full output.

## The hard rule: tickets carry their own context

Another engineer must be able to pick up any ticket you emit and run `/execute-work` on their own machine with no other input. They have a fresh clone, the tracker, and the URLs the ticket links to. They do not have your working directory, your planning notes, or this conversation.

So every fact an implementer needs lives in one of three places, per [Portable context](../../docs/layered-body-format.md#portable-context):

1. **The ticket body.**
2. **The parent epic or initiative body.**
3. **A published technical artifact**, linked by URL. Publish it with `flight-rules tdd create`, which writes a Confluence page on Jira and a GitHub Discussion on GitHub.

Never point a body at a local path, an uncommitted or unmerged file, a `specs/` or planning draft, `.claude/` scratch, or an RFC that exists only in a local `rfcs/` folder. Never leave a decision in the conversation. If you wrote planning notes while you worked, move what matters into a body or the artifact, then forget the file.

`flight-rules` rejects bodies with home paths, `~/` paths, and `file://` URLs. It cannot catch an unmerged repo-relative path or a decision you never wrote down. Step 10 catches those.

## The second hard rule: epics are self-contained

Every epic you emit must be finishable on its own. Keep every blocked-by edge inside one epic. Cross-epic dependencies are avoided at all cost: each one keeps two epics in flight, and a reviewer cannot hold five open epics in their head any better than the author can. Run `flight-rules doc epic-boundaries` and read the full output.

When a dependency would cross epics, restructure before you emit anything:

1. **Move the dependent ticket** into its blocker's epic.
2. **Merge the two tickets**, when one PR would carry both.
3. **Sequence the epics**, so the blocking epic finishes before the dependent one starts.

A cross-epic edge is allowed only when it is absolutely necessary, and only with a one-line justification recorded on the dependent ticket (`ticket block --cross-epic-reason`, step 8). Step 9 fails a breakdown that has a cross-epic edge without one.

## Input — an RFC file or a node id

Two entry modes:

- **RFC file path** (the first hop): a human-authored `rfcs/RFC-NNN.md`. Read its frontmatter `size` and its sections. The RFC file is an input, not a reference. Carry its Problem, Solution, and Acceptance Criteria into the bodies you emit. Link the RFC only when it is merged to a default branch, and then by its GitHub URL, never by its path.
- **Tracker node** (a node written by `/new`, or every subsequent hop): a type and an id, such as `epic 31`. Resolve it through `flight-rules` with the getter for its type — never call GitHub/Jira directly:

  ```bash
  flight-rules initiative get <id>
  flight-rules epic get <id>
  flight-rules ticket get <id>
  ```

  The type decides the getter, and the getter decides the returned `size`; `epic get` reports `epic` for any id, and on GitHub an initiative (a Project, numbered per owner) and an issue can share a number. So never infer the type from a getter's result. When you are given a bare id, ask which type it is. Read the sections from the body. **An emitted node's layered body is the RFC for the next hop** — that is what makes the recursion clean.

If the input is ambiguous, resolve a real file path as an RFC file; otherwise treat it as a tracker node and settle its type first.

### Existing children

A tracker node may already have children, for example an epic that `/new` refined after an earlier breakdown. `epic get` lists them in `childIssues`, and `initiative get` lists its `epics`. Before deriving research briefs, match each sketch item to an existing child:

- **Matched and done:** leave the child alone. If the sketch item now asks for more than the child delivered, propose a new follow-up child for the difference.
- **Matched and open:** propose an update with `ticket edit` or `epic edit` only when the sketch changed what it must do.
- **Unmatched sketch item:** a candidate new child.
- **Child with no sketch item:** flag it to the human; never close or delete it.

Research only the new and changed items. The preview in step 6 shows the matching, and only new children the human approves get created.

## Calling Model (read this before you count invocations)

Each invocation moves the work **exactly one altitude down**. Tickets come out of the epic hop already executable — depth comes from the **fan-out going deep**, not a second per-ticket pass. Starting from an initiative RFC that yields 5 epics × 5 tickets: `1` (initiative→epics) + `5` (each epic→tickets) = **6 calls**, not 31. If per-ticket quality falls short, turn up **fan-out depth/breadth** — never add a fourth altitude.

## Orchestration context

Read `flight-rules doc orchestration-interface` and `flight-rules doc native-orchestration`. Establish one caller context for the input node/RFC, active checkout, fixed base and run ID; use attempt 1 for independent research briefs. Give each brief its own dispatch ID. Research `depth` means survey/deep analysis, not worker nesting depth. Invoke any sibling skill in this caller context, without consuming another worker level.

Human questions and the creation go-ahead require invocation-level `allowHumanQuestions: true` and supported `ask`. Without that opt-in, return `QUESTIONS_DISABLED` with the unresolved decision; unavailable host questions return `QUESTIONS_UNAVAILABLE`. Do not call `ask_human`, publish a question or mutate the tracker to bypass this boundary; a question is still a question on every route. When opted in, wait for an actual answer and honor already supplied answers/authorization. Run `flight-rules doc human-interaction` and read the full output: it sets the route order (the tools first, with the commands as the backup), the one-route rule, return-now/collect-later, and the pinned-comment loop that every question below follows.

Run `flight-rules doc tool-route` and read the full output. The tracker steps in this skill are written as commands. When the session has the tools, read, create, edit and link tracker nodes through them. Documents, checks, repository lookups and git stay commands.

## Working with the human

You are a staff engineer working **with** a PM — not a batch job. Decompose confidently when the picture is clear, but **check in rather than guess** when it isn't.

**Stop and ask the human, and wait for an answer, whenever you hit any of these.** Do not paper over it, and do not pick for them:
- **Ambiguous input** — the Problem / Solution / Acceptance Criteria are too vague to decompose with confidence.
- **Research contradicts the RFC** — a sketched seam doesn't exist in the code, a major seam is missing, or the fan-out surfaces a significant risk/unknown that changes the shape.
- **A real decomposition fork** — there are materially different, reasonable ways to slice or order the work. Present the options and your recommendation; let the human choose.
- **Size mismatch** — the declared `size` looks wrong (e.g. an "epic" that is really an initiative). Flag it before proceeding.

Ask as `flight-rules doc human-interaction` describes, and after every answer check `flight-rules comments`. When you ask, be specific: state what's unclear, show what you found, and offer your recommendation. Wait for the human's direction before continuing; never guess your way past a genuine unknown.

**Always preview before creating anything** (step 6). Creating tracker nodes is irreversible, so never create until the human has seen the proposed breakdown and given the go-ahead.

## Preconditions

- The session may start outside the repository, such as in `~/Developer`. Run each repository-specific command from the target **repo root**, using the tool’s working-directory option or `cd <repo> && <command>`. This includes the parent’s preflight, tracker, Git and PR commands; changing only a worker’s directory is insufficient. When that repo root is not the checkout the tools work in, use the commands there. Initialize task context for that repository and give workers the same target path. No session restart is needed.
- Before the first repository or tracker mutation, run `flight-rules check --workflow break-down-work` and require `"ok": true` for the workflow’s environment checks. Resolve failed required checks before continuing. Use the native harness for permissions and worker dispatch; no runtime evidence file is required. This skill is **tracker-agnostic** — it talks to the configured tracker only through `flight-rules`.

## Process

Track your progress with your own to-do mechanism — one to-do per step, completed in order. This is *internal* progress-tracking, separate from the tracker nodes you **emit** in step 8.

### 1. Read the work item and settle the input altitude

Read the RFC file or `flight-rules <type> get <id>`. Extract:
- **`size`** (RFC frontmatter, or the tracker node's top-level `size`) — the input altitude.
- **Problem / Solution / Acceptance Criteria**, and the size-specific **sketch**: an `Epic Sketch` (on an initiative) or `Ticket Sketch` (on an epic). The sketch is the human's outline of the seams — you will ground each seam in real code. A sketch line may end with `(repo: owner/repo)`; when it does, that is the repository the item belongs in, and you carry it into step 3 and step 5. A sketch line may also end with `(sandbox: host)`: that item needs the raw Mac host, and you carry it into step 5. Note whether the input node itself is marked, as `metadata.sandbox: host` in its `get` output.

### 2. Settle the target altitude and analysis depth

| Input `size` | Produce | Depth | Then |
|---|---|---|---|
| initiative | epics | survey | create initiative + epics, **stop** |
| epic | tickets | deep | create tickets + wire deps, **stop** |
| ticket | one ticket | deep | emit the executable ticket, **stop** |

### 3. Derive research briefs from the sketch

Turn each sketched item into a **research brief** for the #22 `research-agent`:
- **focus** — the seam's question ("how would we build / where does X live").
- **mode** — `internal` by default; `external` when the item leans on an outside library/API/pattern; `mixed` when both.
- **depth** — `deep` for epic→ticket, `survey` for initiative→epic.
- **repository** — set `hints.repos: [owner/repo]` on the brief, naming the repository the seam lives in (the sketch line's `repo:` when it gave one). A seam that spans repositories gets one brief per repository. Resolve each in-scope repository's clone path with `flight-rules repository locate <owner/repo>`; when that repository is not the current checkout, pass the clone path in the brief (for example as `hints.paths`) so the read-only research agent can reach it. When `locate` finds no clone, stop and report it rather than researching the current checkout.

On a hop that produces tickets, always add a cross-cutting brief, itself sent with
`depth: deep` and `mode: internal`, for the repository's build, test and lint commands,
package names and module layout: the exact commands as the repository defines them, with
where each is defined. Static reads only. Send this brief once per repository in scope, each with its own `hints.repos: [owner/repo]`. Resolve each repository's clone path the same way (`flight-rules repository locate <owner/repo>`) and, when it is not the current checkout, pass the clone path in the brief (for example as `hints.paths`); when `locate` finds no clone, stop and report it rather than researching the current checkout. It comes in addition to the one or two other
cross-cutting briefs below.

Add one or two more **cross-cutting briefs** for shared concerns the sketch implies
(a data model, an auth boundary, an existing convention all children must follow).

### 4. Fan out the research — in bounded batches

Use the native agent tools for each separate research brief. Respect any explicit batch bound and the limits exposed by the harness. When numeric capacity is not exposed, dispatch briefs sequentially and wait for each completion; do not require a permission or capacity snapshot. Release completed workers when the host requires it before launching another batch. Programmatic schedulers can use `BoundedDispatchQueue` as described in the shared interface.

Report actual permission, capacity or depth failures with their cause. Wait for an existing worker when its completion can free capacity. Keep every brief separate; do not change host limits, merge briefs or replace unavailable delegation with inline research.

**Dispatch `research-agent` at its declared escalated tier**, deliberately. Research is the one stage in this pipeline with no gate downstream: an implementation is checked criterion-by-criterion by `code-verifier` before it can reach a PR, but a findings report goes straight into the Guided Walkthrough and from there into every ticket derived from it. An error here is amplified, not caught. It is also the cheapest stage — a handful of single-shot, read-only dispatches sitting in front of a per-ticket, multi-turn, up-to-three-attempt execution loop. Do not route by `depth` or `mode` to save money; the saving is a rounding error and the rule is one more thing to get wrong. If a human explicitly requests a cheaper survey, select a named standard-tier registration supplied by the adapter; if none exists, report that limitation rather than overriding the model at dispatch.

Collect and validate every mode-specific findings report against its original dispatch ID and caller context before synthesizing. Preserve input order even when workers finish out of order. A failure, cancellation or malformed report remains attached to its brief and stops synthesis with the named reason; do not invent findings for it.

### 5. Synthesize the breakdown

You hold the RFC context and every findings report. Now decide the children:

- **initiative → epics:** group the work into coherent, independently-shippable epics, each finishable on its own. Draw the epic lines so that no ticket you can foresee would need a blocker in another epic; where one would, move the work or sequence the epics instead. Carry each Epic Sketch line's `(repo: owner/repo)` into the created epic's `### Ticket Sketch` lines with the same suffix, or record it in that epic's `### Decisions`. Each epic's `High-level technical writeup` reflects the *survey* findings (cross-repo shape, integration points). No Guided Walkthrough (epics don't get one). **Propose an epic order** that keeps as few epics in flight as possible, ideally one: the next epic starts only when the one before it is done. Write the order and its reason into the initiative body's `### Decisions`.
- **epic → tickets:** break the work into executable tickets, each roughly one PR. Use the *deep* findings to write each ticket's **Guided Walkthrough** so a standard-tier agent can build it — name the exact files, patterns to follow, integration points, and the test approach, drawn straight from the findings (`files`, `patterns`, `integrationPoints`, `risks`). **Every ticket names exactly one repository** (`owner/repo`), decided here from the research brief that grounded it, even when the whole epic sits in one repository. A change that needs two repositories is two tickets. Decide the dependency ordering between tickets. Every blocker must be a ticket in this epic. If a ticket needs work owned by another epic, restructure (see "The second hard rule") rather than wire the edge; keep it only when it is absolutely necessary, with a one-line justification.
- **ticket:** the single deep node.

**Carry the host mark.** A child is marked host when its sketch line ends with `(sandbox: host)` or its parent is marked host. Carry an Epic Sketch line's `(sandbox: host)` onto the epic you create, and mark every epic you create under an initiative whose `initiative get` shows `metadata.sandbox: host`. An RFC file is marked when its frontmatter or LLM Context block says `sandbox: host`, or the human says so: an initiative or epic you create from a marked RFC is marked too. Never mark a child on your own judgment; if one looks like it needs the raw Mac host and nothing marks it, ask. The mark never starts a host run by itself; the owner confirms every host run in Dash.

**Collect the decisions.** List every choice you or the human made that shapes the work: a slicing call, a rejected approach, a naming rule, an answer to a human question. Each one belongs in the parent body or the technical artifact before any ticket references it (step 8). Decide now whether the context fits in the bodies or needs a technical artifact. Reach for the artifact when the shared context runs past a screen, or when several tickets need the same long explanation.

Every child ties back to the parent's Problem Statement. If the findings **contradict the RFC** — a seam that isn't real, a missing one, or a risk that reshapes the work — do **not** silently restructure: this is a *stop-and-ask* trigger (see "Working with the human"). Surface what you found, propose the adjusted breakdown, and wait for the human's call before continuing.

### 6. Preview the breakdown and get the go-ahead

**Before authoring or creating anything**, present the proposed breakdown to the human and wait for an explicit go-ahead. Creating tracker nodes is irreversible — never skip this. Show the **shape**, not full bodies (those come next), so a wrong call is caught before the authoring effort:

- The parent (initiative/epic) and each child's **title + one-line summary**. On a hop that produces tickets, show each ticket's **repository**. Show `sandbox: host` on every marked child.
- The **dependency ordering** between children (what blocks what). On an initiative hop, the **proposed epic order**. Call out any **cross-epic edge** with its one-line justification, or say there are none.
- Any **assumptions or open judgment calls** you made during synthesis.
- **Where the context will live** — the decisions list, and whether a technical artifact will be published, with its title.

Write the preview as markdown, with the dependency ordering also as a Mermaid `flowchart` block (or a separate `.mmd` file), and publish it (on the commands route, `flight-rules show --file breakdown.md --title "Proposed breakdown"`). Then ask plainly, attached to it, and wait: *"Here's the proposed breakdown — good to create these, or adjust?"* Check `flight-rules comments` before acting on the answer; each pinned comment is a change request, so revise, republish it on the same route, and mark it handled. Revise on feedback and re-preview. Only proceed once the human says go. Never put the artifact's link into a node body; the decisions go in as text.

### 7. Author each child as a layered-body artifact

Run `flight-rules doc layered-body-format`, read the full output, and follow it exactly. Write the prose **directly** (there is no serializer):

- `## Problem Statement`, `## Solution`, `## Acceptance Criteria` (as a `- [ ]` checklist), `## High-level technical writeup`.
- **Open the writeup with a `**Context:**` line** linking the parent initiative, the parent epic, and the technical artifact by key or URL. Leave out any that don't exist. `execute-work` follows this line to the initiative, which an epic payload does not name.
- **Parents carry the decisions.** An epic or initiative body records the breakdown's decisions under `### Decisions` in its writeup, one bullet per choice with its reason. An initiative's decisions include the epic order. A ticket repeats any decision that shapes its own code. It doesn't send the implementer elsewhere for it.
- **Repo-relative paths only for code on the default branch**, or for files the ticket itself creates. Research ran against each brief's repository clone, so confirm a cited path exists on the default branch with `git ls-tree -r --name-only origin/HEAD -- <path>` before you write it in. Run these checks, and the command checks below, in the clone of the ticket's repository (`flight-rules repository locate <owner/repo>` gives its path), against that repository's default branch.
- **Check every walkthrough command against the default branch** before the ticket is
  written. Static reads only. A command the ticket itself adds need not exist yet.
  - Package names and scripts used in `--filter` or `-w`: read `name` and `scripts` with
    `git show origin/HEAD:<dir>/package.json`.
  - The Go module path and directory: `git show origin/HEAD:<dir>/go.mod`.
  - The invocations CI really runs: the workflow files under `.github/workflows/`.
  - Any wording the walkthrough asks for: `flight-rules charter` and the lint config, so
    the ticket never asks for what they reject.
- **Tickets only:** a `<details><summary>Guided Walkthrough</summary>` plain-markdown section (never inside the YAML — a nested fence would break it).
- The `size` of the **child** is implied by the create command you run (`epic create` → epic, `ticket create` → ticket); it is derived from the entity's kind on read, never stored in the LLM-Context block.

A tool takes the body as text. For a command, write each body to a temp file and pass it with `--body-file <file>` — the deterministic way to hand large layered-body markdown (fenced YAML, nested code) to the command without shell-escaping it. A temp file is a transport, not a reference: never name it in any body.

### 8. Create and link through `flight-rules`

Use only `flight-rules`, by tool or command — never the tracker's native API directly.

A tool returns a new node's id as `data.id`. A `partial` create means the node exists: don't create it again, and finish what is left. A `partial` edit means some writes may have landed: read the node and redo only what is missing.

A `partial` `ticket create` under an epic may leave the ticket out of that epic's `childIssues` (`epic get`). No command or tool links it there. Tell the human which ticket id to link to which epic. Don't create the ticket again, and don't link it through the tracker's native API.

**When a write gives no answer, read before you try again**, by either route. The write may have happened, and a second create makes a second node.

- Before the first `ticket create` under an epic, note the ids in its `childIssues` (step 1's read may give them), and add each id you create. After a create that gave no answer, read the epic again with `epic get`. A ticket with your title and an id you hadn't noted is yours: use that id. When there is none, the ticket can still exist without its epic link, so don't create it again on your own. Ask the human to look for it in the tracker, and wait for the answer before any second create. If you can't ask (`QUESTIONS_DISABLED` or `QUESTIONS_UNAVAILABLE`), stop the run and report the title you were creating.
- After `epic link-initiative`, read the initiative with `initiative get` and look for the epic in its `epics`.
- After an edit or a block, read the node you wrote.
- After `tdd create`, read the epic with `epic get`. If `metadata.tddId` is there, use that artifact. If it isn't, the artifact may still exist, so don't create a second one without asking the human.
- An initiative, an unlinked epic or a standalone ticket may have no parent that lists it. Don't create it again on your own: ask the human to look for it in the tracker.

**When the input is a tracker node, it already exists.** Don't create it again. Link new epics to the existing initiative with `epic link-initiative`, create tickets under the existing epic with `--epic-id`, and update the parent's body with its `edit` command when this hop adds decisions. A ticket input is enriched in place: add the Guided Walkthrough and any decisions with `ticket edit`, keeping the human-written sections as they are.

**initiative → epics:**
```bash
# 1. materialize the initiative
flight-rules initiative create --title "<title>" --body-file initiative-body.md   # → { "id": <initiativeId> }
# 2. for each epic
flight-rules epic create --title "<title>" --body-file epic-N.md        # → { "id": <epicId> }
flight-rules epic link-initiative <epicId> --initiative <initiativeId>
```

**Publish the technical artifact first, when step 5 called for one.** It needs the epic's id, and tickets need its URL for their `Context:` line:

```bash
flight-rules tdd create --title "<title>" --body-file tdd.md --epic-id <epicId>   # → { "id": …, "url": … }
```

On an initiative hop, run it after each `epic create` that needs one. On an epic hop, run it before the first `ticket create`. If the epic's body is missing decisions from this hop, add them with `flight-rules epic edit <epicId> --body-file epic.md` before creating tickets. If an artifact for this epic already exists, update it with `flight-rules tdd edit <tddId> --body-file tdd.md` instead of publishing a second one. The artifact is a full document: put the decisions, the cross-ticket explanation, and any diagrams in it, not a pointer to somewhere else.

**epic → tickets:**
```bash
# for each ticket (auto-links to the epic as a sub-issue)
flight-rules ticket create --title "<title>" --body-file ticket-N.md --epic-id <epicId> --repository <owner/repo>   # → { "id": <ticketId> }
# then wire dependencies discovered during synthesis (blocker in the same epic)
flight-rules ticket block <ticketId> --by <blockerTicketId>
# only an edge that is absolutely necessary may leave the epic; flight-rules refuses it without a reason
flight-rules ticket block <ticketId> --by <blockerInAnotherEpic> --cross-epic-reason "<one-line justification>"
```

`ticket block` refuses an edge between two epics unless `--cross-epic-reason` is passed, and records the reason on the dependent ticket. Never reach for the flag to get a refused edge through: a refusal means the breakdown needs restructuring first.

**ticket:**
```bash
# a ticket-sized RFC has no parent epic — omit --epic-id and the ticket is created standalone
flight-rules ticket create --title "<title>" --body-file ticket.md --repository <owner/repo>   # → { "id": <ticketId> }
# a ticket node from /new already exists — enrich it in place
flight-rules ticket edit <ticketId> --body-file ticket.md --repository <owner/repo>
```

For each child marked host, add `--sandbox host` to its create command, or to the `ticket edit` that enriches it. Do the same for an initiative you create from a marked RFC:

```bash
flight-rules initiative create --title "<title>" --body-file initiative-body.md --sandbox host
flight-rules epic create --title "<title>" --body-file epic-N.md --sandbox host
flight-rules ticket create --title "<title>" --body-file ticket-N.md --epic-id <epicId> --repository <owner/repo> --sandbox host
flight-rules ticket edit <ticketId> --body-file ticket.md --repository <owner/repo> --sandbox host
```

Pass no `--sandbox` for any other node.

Only pass `--epic-id` when this hop really does sit under an existing epic. Do **not** invent a wrapper epic to satisfy the flag — a ticket-sized RFC maps to one parentless ticket, and a single-child epic is hierarchy noise.

### 9. Verify and stop

For an epic hop, sanity-check the dependency graph:
```bash
flight-rules epic plan <epicId>   # expect clean waves, no cycles, no unjustified crossEpicEdges
```
If `cycles` is non-empty, fix the offending `block` edges. A cycle makes the command exit with an error, but the tool returns `success`, so read `data.cycles` there. The tool's warnings are in `data.warnings`.

Then check `crossEpicEdges`. **The breakdown fails this check if any entry has `"justification": null`.** Fix it by restructuring (move the ticket, merge the tickets, or sequence the epics) and removing the edge with `flight-rules ticket unblock <ticketId> --by <blockerTicketId>`. Only if the edge is absolutely necessary, record the reason by re-running `ticket block` with `--cross-epic-reason`. A justified edge still goes in your report, so the human sees every edge that leaves the epic.

For an initiative hop, there are no tickets yet. Check instead that the initiative body states the epic order and that no epic's writeup assumes work another epic owns.

### 10. Read each node as a stranger

Fetch every node you created back from the tracker and read it as an engineer on a fresh machine who has never seen this conversation:

```bash
flight-rules ticket get <ticketId>
```

For each one, check:

- Every ticket has a `repository` (it shows in `ticket get`).
- Every node marked host, including an initiative created from a marked RFC, shows `metadata.sandbox: host` in its `get` output, and no other node you created does.
- Every reference resolves from a fresh clone or a URL: tracker keys, artifact URLs, and repo-relative paths that exist on the default branch of the ticket's repository or that the ticket creates.
- No sentence leans on something unwritten: "as discussed", "per the plan", "see my notes", or a decision ID such as `D14` that no body or artifact defines.
- Every command in a Guided Walkthrough was checked against the default branch (package
  names, scripts, module path and directory, CI invocations), and its wording passes the
  charter and lint config.
- The Acceptance Criteria and Guided Walkthrough make sense with only the ticket, its parents, and the linked artifact open.

Any failure is a defect in what you emitted. Fix it now with `ticket edit`, `epic edit`, or a new artifact, then re-read. Don't finish with a node that fails.

Report the created node ids and their links. **Stop — one altitude only.** Do not descend into the children you just created; each re-enters this skill as its own invocation.

## Guardrails

- **One altitude-hop per invocation.** Never recurse within a single run.
- **Never implement.** This skill produces deliverables, not code.
- **Never create nodes without the go-ahead.** Preview first (step 6); creating is irreversible.
- **Check in when unsure, don't guess.** Ask only inside the question opt-in. Ambiguity, RFC/code contradiction, real forks, and size mismatches are all stop-and-wait triggers (see "Working with the human").
- **Everything through `flight-rules`.** The skill stays tracker-agnostic; `flight-rules` resolves GitHub/Jira, by tool or command.
- **Epics are self-contained.** Every blocked-by edge stays inside one epic. A cross-epic edge needs to be absolutely necessary and carry a one-line justification; an unjustified one fails step 9.
- **Bodies follow their format.** A `create` or `edit` that fails with `body does not follow the … format` names each missing or empty section. Fix those sections in the body and run the `create` or `edit` again; nothing was written.
- **Portable context only.** No body references a local path, an unmerged file, or an unwritten decision. Never pass `--allow-local-paths` to get a context pointer past `flight-rules`; publish the context instead.

## What Good Looks Like

- The human saw and approved the breakdown before any node was created; genuine uncertainty was raised with the human and answered before continuing.
- Exactly one altitude was created; the invocation stopped there.
- Every child is a layered-body artifact grounded in real code (its writeup cites what the research actually found, not guesses).
- Tickets carry a Guided Walkthrough concrete enough for a standard-tier agent to execute; epics don't.
- Children are natively linked (epics→initiative, tickets→epic sub-issues) with a clean, cycle-free dependency graph whose edges stay inside one epic, apart from any absolutely necessary edge that carries a recorded justification.
- An initiative breakdown names an epic order that keeps one epic in flight at a time wherever it can.
- Each emitted node could itself be handed straight back into this skill for the next hop down.
- An engineer on another machine could run `/execute-work` on any emitted ticket with no input beyond the ticket id. Every decision lives in a body or a published artifact, and every reference resolves from a fresh clone or a URL.
