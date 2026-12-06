# Merge policy

Orchestrate merges a pull request only where the repository allows it. The policy is a file on the default branch:

```
.github/agent-merge-policy.json
```

It is read from `origin/<default branch>` with `git show`, never from the working tree, so a PR branch or `config set` cannot loosen it. No file means `mode: "never"`. A malformed file also means `mode: "never"`, with a warning.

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

The pull request is open and not a draft, carries no hold label, is `MERGEABLE` with merge state `CLEAN` or `HAS_HOOKS`, has every check at the head commit succeeded (a truncated check list fails closed), has zero unresolved review threads (outdated but unresolved counts), and the reviewer's verdict marker says `APPROVED` for the current head sha. A green review check alone is never enough, because a skipped review job passes. A `skipped` conclusion counts as success except on a check whose name mentions "review" or the reviewer login.

The evaluator lists every failed rule, not only the first.

## Blocker codes

| Code | Cleared by |
|---|---|
| `policy-never` | human |
| `hold-label` | human |
| `verdict-not-approved` when the outcome is `ESCALATE` | human |
| `merge-state-blocked` | human |
| `verdict-not-approved` for any other outcome | agent |
| `not-open`, `draft`, `no-reviewer-verdict`, `verdict-stale` | agent |
| `checks-pending`, `checks-failed`, `checks-truncated` | agent (or wait) |
| `unresolved-threads`, `conflicting`, `behind` | agent |
| `merge-state-unknown` | agent (wait and re-read) |

## Never `--admin`

A merge that branch protection blocks becomes a human question, never a bypass. Do not merge with `--admin`.
