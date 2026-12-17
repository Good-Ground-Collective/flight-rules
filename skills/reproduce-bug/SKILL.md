---
name: reproduce-bug
description: "Reproduces a Jira bug in the running product and documents it on the ticket: reads the ticket through the flight-rules CLI, dispatches the qa-engineer agent to drive the web client and capture before/after evidence, writes a Bug Report body with steps, root cause and Fixed When criteria, attaches the evidence, and swaps the Agentic-Reproduction label. Never fixes the bug, never changes workflow status, never prompts. Use when a bug lands and a human needs steps and evidence before anyone touches code."
---

# Reproduce Bug

This is the skill that turns a landed bug into a document a human can act on. You are handed a **ticket id**; you hand back a ticket carrying a Bug Report body, a comment with before/after evidence, and exactly one outcome label. The `qa-engineer` agent looks; you write. Every tracker write is yours, and every one goes through `flight-rules`.

**The hard rule: this skill never fixes the bug, never changes the ticket's workflow status, and never prompts in its happy path.** Those are one rule with three faces. You reproduce and describe a bug — you do not touch the code that causes it, you do not move the ticket across the board, and you do not stop to ask a human anything the run can decide for itself.

**Terminal state:** the ticket carries a Bug Report body per the output of `flight-rules doc bug-report-format`, a comment with the before/after evidence inline, and exactly one of `Agentic-Reproduction-Success` or `Agentic-Reproduction-Failure`; the user holds a run summary with the outcome, the label, the evidence paths, and any open questions.

## Orchestration context

Read `flight-rules doc orchestration-interface` and `flight-rules doc native-orchestration`. Preserve or initialize the ticket's caller context (run/task IDs, active checkout, working directory, fixed base and attempt 1). Use `dispatch` with the named `qa-engineer` registration and retain the original request beside its role report. Confirm the named worker is exposed before the first ticket mutation. The harness enforces permissions and depth; report actual dispatch failures with their cause. If a later report has a mismatched identity or invalid shape, follow Error handling to clear the in-progress label and stop. Invoke sibling skills in the same caller context, without an extra worker level.

This invocation is unattended: `allowHumanQuestions` is always false. Return missing inputs as `needs`/`openQuestions` and a named failure; never invoke `ask`, call `ask_human`, publish a question or infer an answer. A failed execution or malformed report cannot stand in for reproduction evidence.

## Preconditions

- Before the first repository or tracker mutation, run `flight-rules check --workflow reproduce-bug` and require `"ok": true` for the workflow’s environment checks. Return failed checks as named `needs:` results without prompting. Use the native harness for permissions and worker dispatch; no runtime evidence file is required.

- You are handed a **ticket id**.
- The session may start outside the repository, such as in `~/Developer`. Run each repository-specific command from the target **repo root**, using the tool’s working-directory option or `cd <repo> && <command>`. This includes the parent’s preflight, tracker, Git and PR commands; changing only a worker’s directory is insufficient. Initialize task context for that repository and give workers the same target path. No session restart is needed.
- **Config comes from the CLI.** It merges the user's and project's Claude Code settings with the flight-rules config file; `flight-rules config show` prints the result and where each value came from. Never hand-edit a config file; write with `flight-rules config set`.
- The tracker is **Jira**. The label lifecycle and the reporter mention are Jira shapes.
- The workflow check includes the capture tool probes and required QA instructions. Fix failed required checks before labelling the ticket; optional tool results do not become new requirements.

- QA instructions exist. Read them once, passing `--from` the directory of the code the bug lives in when the ticket names it:

  ```bash
  flight-rules qa instructions --from <dir>
  ```

  `"found": false` is a stop. Where they live and what they cover is the output of `flight-rules doc qa-instructions`. Read every source, nearest first.

- The access the QA instructions name is available headlessly. Check each environment variable they name with `printenv <VAR> >/dev/null`, never by printing it. When something a human must supply is missing, stop with one line, `needs: <what to provide>`. Do not pre-check a secrets manager's sign-in state; the agent resolves secrets inside the wrapper the instructions name.

## Process

You MUST create a todo per step and complete them in order.

### 1. Read the ticket

```bash
flight-rules ticket get <id>
```

From the JSON take `title`, `body`, `bodyFormat` (present only when the project's shape mapping sets a `format`), `issueType`, `labels`, `reporter`, `attachments`, and `metadata`.

Refuse before any mutation, each with the stated reason, when:

- The ticket is not a bug — "not a bug ticket; verify-ticket handles stories". `bodyFormat` decides when present: `bug-report` is a bug and `layered-body` is not, whatever the issue type is called. Without `bodyFormat`, it is a bug only when `issueType` is `Bug` or `metadata.kind` is `bug`.
- `labels` contains `Agentic-Reproduction-Success` — "already reproduced; run verify-ticket after the fix lands".
- `labels` contains `Agentic-Reproduction-In-Progress` — "another reproduction is active; wait or clear the label".

Confirm the working tree is clean; read-only inspection is fine:

```bash
git status --porcelain
```

Any output means stop and report — the agent's reversible flips must start from a clean tree.

### 2. Mark the reproduction in progress

```bash
flight-rules ticket label <id> --add Agentic-Reproduction-In-Progress
```

From here every exit path swaps this label in a single `ticket label` call, so no run leaves `In-Progress` behind.

### 3. Dispatch the qa-engineer agent

Dispatch `qa-engineer` in **`reproduce`** mode. Pass **no `model` argument** — reproduce runs on the agent's frontmatter default, which is the tier chosen for locating a symptom's layer. Hand it, and nothing you have added on top:

- The ticket's **full body, verbatim** — every section, not a summary.
- The reporter's **`attachments`** (filenames and ids) as prior evidence.
- The **QA instruction source paths**, nearest first, from Preconditions.
- The **evidence directory** it writes into: the `path` printed by `flight-rules qa evidence-dir <id>`.
- The **charter path** printed by `flight-rules doc qa-charter --path`; run the command and pass that path.
- The **capture-protocol path** printed by `flight-rules doc evidence-capture --path`; run the command and pass that path.

Do not include your own opinion on how to reproduce it. The charter and the QA instructions are the guidance; anything you add is a third voice the agent has to reconcile.

Read the agent's trailing YAML and branch on one key: `reproduced`.

### 4. Success path — `reproduced: true`

Run `flight-rules doc bug-report-format` and read the full output. Author the Bug Report body to a temp file in its exact section order. Map the agent's YAML into the sections:

- `## Symptom` — the reporter's original description text, **verbatim**, then the agent's `summary`.
- `## Environment` — the environment name and host the QA instructions gave, the date, the account role used.
- `## Steps To Reproduce` — `steps` numbered, then `after` continuing the numbering; then the trap block, verbatim shape:

  ```markdown
  > [!CAUTION]
  > **Trap for QA:** <trapForQA>
  ```

- `## Expected vs Actual` — one line each: the expectation from the ticket, the observed symptom.
- `## Root Cause` — `rootCause`.
- `## Fixed When` — each `fixedWhen` entry as `- [ ] <text>`.
- `## Evidence` — one `![<caption>](./<basename>)` per image, before then after, then one per video.
- `<details><summary>Reproduction Notes</summary>` — the layer, the request and response the agent named, the data setup, the reversible flip and its restore.

Do **not** write the LLM Context block; the CLI splices it. Then write the body:

```bash
flight-rules ticket edit <id> --body-file <path>
```

Write a comment body to a temp file listing the before and after frames as `![<caption>](./<basename>)`, then post it with one `--attach` per manifest item, in phase order — before, then after, then video:

```bash
flight-rules ticket comment <id> --body-file <path> --attach <file>#<caption>
```

Swap the label in one call:

```bash
flight-rules ticket label <id> --remove Agentic-Reproduction-In-Progress --add Agentic-Reproduction-Success
```

### 5. Failure path — `reproduced: false`

Write a one-paragraph comment to a temp file. It **begins** with a reporter mention, then the agent's reason as a lead clause, then the fixed sentence:

```text
@{<reporter accountId>|<reporter display name>} <reason, no trailing period>; couldn't reproduce this from the ticket as written. Could you share any more detail — exact steps, environment, the affected record, or a screenshot/recording?
```

When the agent's reason names a native-only or offline-only surface — mobile app UI, offline mode, a gesture a web client cannot send — the reason is "This appears to be a mobile-app UI issue the automated reproduction cannot exercise yet". Post it:

```bash
flight-rules ticket comment <id> --body-file <path>
```

Swap the label in one call:

```bash
flight-rules ticket label <id> --remove Agentic-Reproduction-In-Progress --add Agentic-Reproduction-Failure
```

### 6. Report

Give the user, in this order: the outcome, the final label, the evidence paths, the ticket URL, and every `openQuestions` entry verbatim.

## Guardrails

- **Never `flight-rules ticket status`.** This skill documents a bug; it never moves the ticket across the board.
- **Never edit code or app data** beyond the reversible flip the agent captures and restores. The agent looks; it never writes. You write only to the tracker.
- **Every tracker write goes through `flight-rules`.** Read-only `git status` and `gh` inspection is fine; native tracker APIs are not.
- **One `ticket label` call per outcome**, removing `In-Progress` and adding the outcome together, so the label is never orphaned.
- **The label lifecycle is exactly** `Agentic-Reproduction-In-Progress`, `Agentic-Reproduction-Success`, and `Agentic-Reproduction-Failure`. No other reproduction label exists.
- **No human questions in the happy path.** A missing input is a failure with a reason, not a question.

## Error handling

- **Agent returns `needs`** → surface each item to the user as a `needs:` line, and take the failure path with the reason "reproduction blocked: needs <first item>", so the ticket is not left in progress.
- **Agent returns `openQuestions`** → surface them to the user unanswered, and take the failure path with the reason "reproduction blocked: <first question>", so the ticket is not left in progress.
- **Capture produced nothing** (`evidence.items` empty on `reproduced: true`) → take the failure path with the reason "captured no evidence".
- **A CLI error after step 2** → attempt the failure label swap with the error as the reason, then stop and report. Never leave `In-Progress` behind.
- **Missing QA instructions or access** → stop before step 2 with the missing thing named in a `needs:` line. Never prompt.

## What Good Looks Like

A reviewer can grade a run against this list:

- The Bug Report body reads top to bottom for a QA who never saw the code, in the section order of `docs/bug-report-format.md`, with the reporter's original description preserved under Symptom.
- The comment shows the symptom and its absence — the before and after frames, captioned, attached natively.
- The ticket carries exactly one of `Agentic-Reproduction-Success` or `Agentic-Reproduction-Failure`, and no run ever leaves `Agentic-Reproduction-In-Progress` behind.
- No code changed, no app data was left mutated, and the ticket's workflow status is untouched.
- On the failure path the comment opens with the reporter mention and carries the fixed sentence, and a native-only or offline-only surface took that path with the surface named.
- The human was never prompted.
