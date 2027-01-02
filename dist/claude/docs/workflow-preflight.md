# Workflow preflight

Run the environment checks before a workflow changes repository files, git state or tracker state:

```bash
flight-rules check
flight-rules check --workflow execute-work
flight-rules check --workflow remediate-review
```

No runtime evidence file is required. The native harness owns permissions and worker scheduling. The check reports what its probes observe; it does not grant access or guarantee that later writes or dispatches will succeed.

The first command reports `scope: "environment"`. Selecting `execute-work`, `execute-wave`, `orchestrate`, `break-down-work`, `reproduce-bug`, `verify-ticket` or `remediate-review` adds the relevant environment requirements and reports `scope: "workflow"` and the selected workflow. Both preserve the public `checks`/`ok` shape. Each check retains `name`, `ok`, `detail` and optional `required`; failures can also carry `code` and `remedy`. A check with `required: false` never makes the overall result fail.

## Select the target repository

The session can start in `~/Developer` or another parent directory. Run the check in the repository selected for the task:

```bash
cd ~/Developer/my-repo && flight-rules check --workflow execute-work
```

The tool’s working-directory option is equivalent. The check uses the command’s working directory, not the session’s launch directory. Target the same repository for subsequent worktree, Git and PR commands and worker dispatches. Tracker, config and mission commands run from the launch directory instead (the clone, when the launch directory resolves no tracker in a single-repository mission); the clones must resolve the same tracker. A parent check run in `~/Developer` cannot infer which child repository a later worker will use. Set the directory on each command; no session restart or runtime file is needed.

A mission can span repositories. `orchestrate` and `execute-wave` read the repositories in scope from `flight-rules mission status`, find each clone with `flight-rules repository locate <owner/repo>`, and run this check, the clean-checkout check, `worktree prune` and the base and merge-policy summary once per repository, each from that repository's clone. A repository with no single clone is a human question before the go-ahead.

## What the check establishes

| Observation | Scope and limit |
| --- | --- |
| Config and credentials | Required values are present; secrets are never printed. For a Jira tracker, `credentials` names the sign-in in use (API token or OAuth token) and the variable holding it, or the [saved login](./jira-sign-in.md). With no Jira token variable set and nobody signed in, it names both the variables and `flight-rules auth login jira`. For a GitHub tracker it accepts the GitHub App, `GITHUB_TOKEN` or the `gh` login |
| GitHub sign-in | `github:sign-in` is advisory (`required: false`) and names the sign-in for the tracker (GitHub App, `GITHUB_TOKEN`, `gh login` or none) and for pull requests (GitHub App, `GH_TOKEN`, `GITHUB_TOKEN`, `gh login` or none). With a Jira tracker it names only the one for pull requests. When the tracker answers, it warns if the token's scopes lack `project` and says how to add it; for app and fine-grained tokens it says the scopes can't be listed |
| Jira token file | Only with `JIRA_OAUTH_TOKEN_FILE`: `jira:token-file-mode` is advisory (`required: false`) and warns when other users can access the file |
| Jira cloud id | Only with `JIRA_OAUTH_TOKEN_FILE` or `JIRA_OAUTH_TOKEN`, so left out under the saved Jira login: `jira:cloud-id` compares the cloud id with the one `https://<jiraHost>/_edge/tenant_info` gives, asked without a login. It is advisory (`required: false`), warns when they differ, and is left out when the site doesn't answer |
| Tracker reachability | Existing GitHub repository/Jira identity read succeeds; tracker writes are not tested |
| GitHub login | Existing `gh auth status` probe succeeds |
| GitHub push entitlement | Existing repository permission query reports account entitlement; no push occurs and transport/branch rules remain untested |
| GitHub App identity | Only when an app identity is configured: `identity:key-mode`, `identity:token`, `identity:installation` and `identity:permissions` check the key file's mode, that a token mints, that the app is installed on the repository and that it holds every required permission, each naming its cause; with `FLIGHT_RULES_GITHUB_APP_TOKEN` or `FLIGHT_RULES_GITHUB_APP_TOKEN_FILE` the key is never read and `identity:permissions` is advisory (`required: false`); `identity:key-mode` is skipped for the former, and for the latter is an advisory check that group and other users cannot access the token file. See [github-app-identity.md](./github-app-identity.md) |
| Git remote read | `git ls-remote origin` succeeds for code workflows; read access does not prove write access |
| Git context | The active checkout is a Git working tree and HEAD resolves to a commit |
| Local write access | Filesystem access checks on the working directory and Git/worktree common metadata; no file or ref is written and harness restrictions still apply |
| pnpm store filesystem | `execute-wave` and `orchestrate` only: `local:pnpm-store-filesystem` is advisory (`required: false`) and warns with `CROSS_FILESYSTEM` when `pnpm store path` and the worktree root are on different filesystems, so ticket worktree installs would copy packages instead of hard-linking them; it reports `ok: true` with a skipped detail when the repository does not use pnpm or pnpm is unavailable; bind mounts can share a device id and still refuse hard links |
| Plugin version | `plugin-version` is advisory (`required: false`) and appears only when the `flight-rules` command on PATH and the installed plugin are different versions. See [native installation](./native-installation.md#version-warnings) |
| QA tools/instructions | Required for QA workflows; existing optional/general-check behavior remains available |

On the command line, `credentials` for a GitHub tracker asks `gh` for its login when there is no app and no `GITHUB_TOKEN`, unless `GH_TOKEN` is set, `GITHUB_TOKEN` is blank or `FLIGHT_RULES_GH_LOGIN` is `off`. A token read from `gh` is removed from everything the check prints. The MCP server and library callers that don't ask for the `gh` login don't use it.

As the GitHub App, `credentials` passes without `GITHUB_TOKEN` for a GitHub tracker, and `tools:gh-push` is not run because GitHub omits repository permissions for installation tokens; `identity:permissions` (Contents write) stands in for it. `tools:gh-auth` is still run and required as the app, because raw `gh` runs as the owner and needs an owner `gh` login (or `GH_TOKEN`/`GITHUB_TOKEN`). Under `--as me`, or with no app configured, both behave as described above. See [github-app-identity.md](./github-app-identity.md).

Code workflows are `execute-work`, `execute-wave` and `orchestrate`. They require GitHub login and push entitlement even with a Jira tracker. `remediate-review` requires config, tracker credentials and reachability, `gh` and GitHub login. It reports push entitlement as advisory (`required: false`) because GitHub omits repository permissions for App installation tokens, and it does not require the QA capture tools (`playwright-cli`, `ffmpeg`). Other workflows do not require push entitlement. QA instruction discovery is optional in a general check and required in QA workflows.

Native subprocess probes have a 10-second timeout and a bounded output buffer; tracker ping receives a cancellation signal and the same deadline. Under the saved Jira login, the login may be renewed before that deadline starts, so `flight-rules check` can take longer than the deadline suggests. `credentials` stops waiting for `gh auth token` after that time and fails, without stopping `gh`. Library constructors accept a positive timeout up to 60 seconds. Jira’s bounded ping does not enter rate-limit retry backoff. No probe pushes, creates repository content, writes a test file or modifies permissions; the one exception is that, with a GitHub App identity configured, `identity:token` mints a short-lived installation token that is cached for later commands. Every GitHub request the identity checks make shares the same timeout. Services use the invocation’s working directory and environment without changing global process state.

## Native execution

Use the running harness’s named agent tools and respect its permission and scheduling controls. Handle an actual dispatch or operation failure with its cause and remedy. Missing numeric limits or a permission snapshot do not prevent native execution. See [native bindings](./native-orchestration.md) for task identity, report validation and ticket subagents bounded by `maxTicketsInFlight` when capacity is not exposed.

`AUTHENTICATION` identifies credential/login failures; `MISSING_TOOL` identifies an absent executable. `NETWORK` covers DNS, connectivity and service failures, including connection refusal. It does not identify a sandbox. `PERMISSION_DENIED` records a known operation/account-policy denial; `TIMEOUT` identifies a probe that exceeded its deadline. Unexpected failures remain `UNKNOWN`. Diagnostics redact known credential values, including a token read from a file, authorization headers, URL credentials and common token parameters. Under an OAuth sign-in, the advice for a 401 from Jira covers an expired token and missing scopes.

Unattended reproduction and verification return failed checks or operation errors as named `needs` results without prompting. Existing user authorization remains valid; preflight is not an additional approval requirement. The harness still enforces access when each operation runs.

## Compatibility

The CLI no longer accepts `--runtime-file`. Remove that argument from existing invocations; do not generate a replacement file.

`WorkflowEvidenceSchema`, `WorkflowEvidence`, `ReadinessOptions.evidence` and the readiness service signatures remain available for programmatic consumers. Supplying evidence explicitly opts into the existing caller/worker diagnostics, including scoped context, permissions and dispatch limits. Denied, unknown, malformed or mismatched supplied evidence still fails validation or the applicable checks. Code workflows with explicit evidence also validate its repository root and fixed base instead of using HEAD. Omitting evidence runs environment probes only and makes no assertion about host capabilities.

Native skills do not use this optional SDK diagnostic path. Host adapters that use it supply their own observations in memory; the library cannot authenticate those observations or grant permissions.
