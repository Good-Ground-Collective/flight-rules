# Merge policy

Orchestrate merges a pull request only where the repository allows it. The policy is a file on the default branch:

```
.github/agent-merge-policy.json
```

It is read from the fully qualified `refs/remotes/origin/<default branch>` with `git show`, so a local branch or tag named `origin/<default branch>` cannot shadow it, and never from the working tree, so a PR branch or `config set` cannot loosen it. No file means `mode: "never"`. A malformed file also means `mode: "never"`, with a warning.

## Schema

The schema is strict: unknown keys are rejected.

| Key | Values | Default |
|---|---|---|
| `v` | `1` | required |
| `mode` | `never`, `when-ready` | `never` |
| `reviewer` | login of the reviewer whose state marker is the verdict | none; required for `when-ready` |
| `holdLabels` | labels that block a merge, matched case-insensitively | `["hold", "do-not-merge"]` |
| `method` | `squash`, `merge`, `rebase` | `squash` |
| `deleteBranch` | boolean | `true` |

```json
{
  "v": 1,
  "mode": "when-ready",
  "reviewer": "example-review-bot[bot]",
  "holdLabels": ["hold", "do-not-merge"],
  "method": "squash",
  "deleteBranch": true
}
```

## Ready means all of

The pull request is open and not a draft, carries no hold label, is `MERGEABLE` with merge state `CLEAN` or `HAS_HOOKS`, has every check at the head commit succeeded (a truncated check list fails closed), has zero unresolved review threads (outdated but unresolved counts, under its own code), and the reviewer's verdict marker says `APPROVED` for the current head sha. A green review check alone is never enough, because a skipped review job passes. A `skipped` conclusion counts as success except on a check whose name mentions "review" or the reviewer login.

The evaluator lists every failed rule, not only the first.

## Blocker codes

| Code | Cleared by |
|---|---|
| `policy-never` | human |
| `hold-label` | human |
| `verdict-not-approved` when the outcome is `ESCALATE` | human |
| `outdated-threads` | human |
| `merge-state-blocked` when no agent-cleared reason is also listed | human |
| `merge-state-blocked` alongside an agent-cleared reason | agent |
| `verdict-not-approved` for any other outcome | agent |
| `not-open`, `draft`, `no-reviewer-verdict`, `verdict-stale` | agent |
| `reviewer-usage-limit` | agent (wait) |
| `checks-pending`, `checks-failed`, `checks-truncated` | agent (or wait) |
| `unresolved-threads`, `conflicting`, `behind` | agent |
| `merge-state-unknown` | agent (wait and re-read) |

`unresolved-threads` counts only threads that are not outdated, which remediation can work. An unresolved outdated thread sits on code the branch has since changed, so remediation skips it; `outdated-threads` asks a person to resolve it or say it still applies.

`reviewer-usage-limit` is reported when the newest reviewer comment is an INCOMPLETE verdict for the current head that says the review bot reached its Claude usage limit. It replaces `verdict-not-approved` and drops the reviewer's own failing check from `checks-failed`, so `mission status` says `wait`. Its detail is `resets <time>` when the bot gave a reset time (an ISO time for the form `YYYY-MM-DD HH:MM UTC`, the bot's own text for anything else) and `reset time unknown` otherwise. Other failing checks still report `checks-failed`. Once the reset has passed, `flight-rules pr rerun-review <number>` re-runs the reviewer's workflow run on the head. It prints the run it re-ran and the attempt it started, and fails with a named error when the head has no reviewer check, none that ran in a GitHub Actions run, or runs whose reviewer check names differ (runs that carry the same names re-run the newest). It needs a token that may re-run workflows.

GitHub reports `BLOCKED` for any rule branch protection enforces, including pending checks, open threads and a missing approval. So `merge-state-blocked` is human only when nothing else on the list explains it. Next to a pending check or an open thread it is agent-cleared, and the pull request waits or goes to remediation.

## Never `--admin`

A merge that branch protection blocks becomes a human question, never a bypass. Do not merge with `--admin`.

## Merging

`flight-rules pr merge-status <number>` is read-only. It reads the policy from `origin/<default branch>`, reads the pull request's signals and prints the decision:

```json
{ "number": 12, "decision": { "status": "ready", "headSha": "abc123", "method": "squash", "deleteBranch": true }, "policy": { "mode": "when-ready", "method": "squash", "reviewer": "example-review-bot[bot]" }, "warning": null }
```

`flight-rules pr merge <number>` first fetches the default branch into `origin/<default branch>` with an explicit refspec, so a stale local ref cannot authorize a merge, then re-reads the signals and evaluates again. When the decision is `ready` it runs `gh pr merge <number> --repo <repo> --<method> --match-head-commit <headSha>`, adding `--delete-branch` when the policy says so and the base branch has no merge queue (gh refuses the flag with a queue, so a queued branch is left for the repository's auto-delete setting). It never passes `--admin`, so branch protection still applies, and the head pin makes GitHub refuse the merge if the branch moved after the evaluation. GitHub composes the merge message; the verb sets no subject or body.

The result adds `"result"`, read from the pull request after the call: `merged`, `queued` (merge queue) or `auto-merge-enabled`. If the pull request is none of these the command fails rather than reporting a merge.

When the decision is `blocked`, no merge call is made. The decision is printed with `"result": null` and the command exits non-zero with a `MergeBlocked` error naming the codes, for example `merge blocked: draft, unresolved-threads`.

Both verbs also check that the `origin` remote is the pull request's repository, comparing host, owner and name. When it is not (a fork checked out as `origin`, say), names no host (a local path) or cannot be read, the policy falls back to `mode: "never"`, so another repository's policy cannot authorize the merge.

A policy warning (an unreadable policy file, a failed refresh fetch or an `origin` that is not the pull request's repository, each of which disables merging) is in the `warning` field and is also written to stderr by the CLI.
