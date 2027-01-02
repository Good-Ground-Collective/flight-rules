---
name: setup
description: "First-run setup for the flight-rules plugin. Configures flight-rules for the current host, installs required native registrations, and verifies workflow readiness."
---

# Setup

This skill writes the flight-rules configuration and verifies your environment is ready. It takes about two minutes the first time, and less in every later repository, because shared values only need setting once.

## Host and installation

Read `flight-rules doc native-installation` for the current host's installation and settings mechanics. Use the native package's CLI, which identifies its host. With the generic npm CLI, set `FLIGHT_RULES_HOST` to the current host as documented there. Do not infer the host from which hidden directory happens to exist in the repository.

Check that the installed skills and named worker registrations are discoverable by the running host. Follow the adapter's registration step when needed, preserving existing definitions; a file-presence check alone does not establish native discovery or dispatch permissions. If the CLI is unavailable, read the bundled `docs/native-installation.md` beside this skill's plugin installation and follow its PATH instructions.

The session may start outside the repository, such as in `~/Developer`. Run configuration and workflow checks in the target repository using the tool’s working-directory option or `cd <repo> && <command>`. Apply this to each command; do not assume a previous shell call changed later calls’ working directory. No session restart is needed.

## Where config lives

The CLI merges four scopes, lowest precedence first. `flight-rules config show` reports the selected `host` and the exact `layers` paths; use those paths rather than constructing them.

| Scope | Use it for |
| --- | --- |
| `user` | Shared tracker, account, status and RFC-storage defaults |
| `project` | Team-shared repository values such as `repo` |
| `local` | Values for this checkout/machine |
| `file` | The existing flight-rules config file; it retains highest precedence |

Write values through `flight-rules config set <key> <value…> --scope <scope>`; array keys take several values. Native installation documentation describes where each adapter stores the scopes. Never store credentials in these files.

## Step 0: Read what is already configured

Run:

```bash
flight-rules config show
```

It prints the selected `host`, exact `layers`, merged `values`, the scope each came from (`sources`), and whether they form a complete config (`valid`, with `error` naming what is missing). Show the user the current values and their scopes. Ask whether to reconfigure or only fill the gaps. When user-scope settings already cover the tracker, skip every question below whose answer is already there; a new repository usually needs only `repo`. When `values` is empty, nothing is configured yet; continue from Step 1.

When writing, offer the scope from the table above as the default for each key, and let the user override it. When a `flight-rules.local.md` already exists, offer to move its values into settings: `config set` each one in its new scope, preserve the original file while comparing every key, then remove it only when the user has authorized the migration and the destination scopes contain the original values. Rerun `config show` to confirm precedence after removal.

---

## Step 1: Verify the binary

Run:

```bash
flight-rules --help
```

If this fails, the binary is missing or not in PATH. Tell the user:

> "The flight-rules binary is not reachable. Follow the current host’s bundled native-installation guide, then put that installation’s `bin` directory on PATH or invoke its CLI by absolute path."

Stop if the binary is not working.

---

## Step 2: Choose the task tracker

Ask:

> "Which task tracker will this project use — **GitHub** (Issues) or **Jira** (Jira + Jira Product Discovery + Confluence)?"

The rest of setup branches on this answer. Follow **Step 3–6 (GitHub)** or **Step 3–6 (Jira)** accordingly.

---

## Step 3 (GitHub): Check the GitHub sign-in

The tracker uses `GITHUB_TOKEN` when it is set, and otherwise the `gh` login. Run:

```bash
echo "${GITHUB_TOKEN:+set}"
gh auth status --hostname github.com
```

If the first line prints nothing and `gh` is not signed in, tell the user:

> "There is no GitHub sign-in. Sign in to `gh` before continuing:
> ```bash
> gh auth login
> ```
> Or export `GITHUB_TOKEN`."

The `gh` login is not used when `GH_TOKEN` is set, `GITHUB_TOKEN` is blank or `FLIGHT_RULES_GH_LOGIN` is `off`; then `GITHUB_TOKEN` is required.

The login or token needs `repo` scope for task tracker operations, `project` for initiatives and `read:org` for `flight-rules users get`.

Stop if there is no sign-in.

---

## Step 4 (GitHub): Collect configuration

Ask each question in order. Keep it conversational — one question at a time.

**Repo**
> "Which GitHub repository will this project track issues in? Use `org/repo` format (e.g. `Good-Ground-Collective/my-project`)."

Validate that the input contains exactly one `/`.

**RFC storage**
> "Where should RFCs be saved — locally in this project's `rfcs/` folder, or in a shared global RFC repository?"

- If local: no follow-up needed.
- If global: ask for the path:
  > "What's the absolute path to your RFC repository? (e.g. `/Users/seth/rfcs`)"

**Default labels** (optional)
> "Any default labels to apply to every issue created from this project? Hit enter to skip."

If they provide labels, split on commas and strip whitespace. If they skip, use an empty list.

**QA lane** (optional)
> "Will this repo use the QA lane (`capture-evidence`, `reproduce-bug`, `verify-ticket`)?"

Remember the answer for Step 7.

## Step 5 (GitHub): Write the config

Write each answer with `flight-rules config set`, using the scopes from **Where config lives**:

```bash
flight-rules config set tracker github --scope user
flight-rules config set rfcStorage <local|global> --scope user
flight-rules config set rfcStoragePath <path> --scope user        # global storage only
flight-rules config set defaultLabels <label1> <label2> --scope user   # only if given
flight-rules config set maxTicketsInFlight <n> --scope user          # only if given; default 3
flight-rules config set repo <owner/repo> --scope project
```

Skip any key Step 0 showed is already set to the right value.

**GitHub App identity** (optional): if the user wants agents to act as a GitHub App rather than as them, point them to `flight-rules doc github-app-identity` for creating, installing and configuring the app. Do not create the app or handle its key for them.

## Step 6 (GitHub): Smoke test

Run:

```bash
flight-rules users get
```

The command prints a JSON array of `{ accountId, displayName }` pairs — the `accountId` addresses a user in a mention, the `displayName` is what a human reads.

- If it returns a JSON array (even empty): run `flight-rules check` and read its `github:sign-in` entry, which names the sign-in for the tracker and for pull requests. If it says the `project` scope is missing and the user wants initiatives, give them the fix it names; it does not fail the check. A GitHub App or fine-grained token has no scopes to list, and the entry says so. Then setup is complete. Tell the user:
  > "Setup complete. `flight-rules` is configured for `<repo>`. Try `/new` to start your first piece of work."
- If it returns an error: show the error and explain likely causes:
  - 401/403 — the token or `gh` login lacks `read:org` scope or doesn't have access to the org
  - 404 — the org in the repo field doesn't exist or the token can't see it
  - Parse error — the config file was written incorrectly; show the file and offer to fix it
  - `identity:key-mode`, `identity:token`, `identity:installation`, `identity:permissions` — `flight-rules check` reports these when a GitHub App identity is configured, in which case it needs no `GITHUB_TOKEN`; `tools:gh-auth` still needs an owner `gh` login (or `GH_TOKEN`/`GITHUB_TOKEN`) because raw `gh` runs as the owner. They report the key file's mode, a failed token mint, an app not installed on the repository, and missing app permissions; each names its cause and remedy, and `flight-rules doc github-app-identity` has the fix.

---

## Step 3 (Jira): Sign in

Jira, Jira Product Discovery, and Confluence share one sign-in, which is one of three kinds:

| Sign-in | Set up with | Also needs |
| --- | --- | --- |
| Saved login | `flight-rules auth login jira`, in a browser | Nothing |
| OAuth token | `JIRA_OAUTH_TOKEN_FILE` (a file something else keeps renewed), else `JIRA_OAUTH_TOKEN` | The site's cloud id, in `JIRA_CLOUD_ID` or the config's `jiraCloudId` |
| API token | `JIRA_TOKEN`, `JIRA_API_TOKEN` or `JIRA_API_KEY` | The account email, in `JIRA_EMAIL` or the config's `jiraEmail` |

The CLI uses the first that is set: `JIRA_OAUTH_TOKEN_FILE`, then `JIRA_OAUTH_TOKEN`, then the API token variables, then the saved login. Once an OAuth variable is set, nothing falls back to the API token. Once any token variable is set, nothing falls back to the saved login. Do not ask the user to rename or re-export a token they already have under one of these names. Run:

```bash
for v in JIRA_OAUTH_TOKEN_FILE JIRA_OAUTH_TOKEN JIRA_TOKEN JIRA_API_TOKEN JIRA_API_KEY; do [ -n "$(printenv "$v")" ] && echo "token: $v"; done; echo "email: ${JIRA_EMAIL:+set}"; echo "cloud id: ${JIRA_CLOUD_ID:+set}"
flight-rules auth status
```

`flight-rules auth status` exits 0 when a saved login is signed in, and 1 when not.

- If a `token:` line prints, commands use that token. Someone whose token works does not need to change. Go to Step 4.
- If none prints and `auth status` exits 0, they are signed in. Go to Step 4.
- Otherwise offer the browser sign-in first, and the API token as the other way.

**Browser sign-in.** First ask Step 4's **Host** question and write the answer. The sign-in uses it to choose among several approved sites.

```bash
flight-rules config set jiraHost <host> --scope user
```

A person has to approve the sign-in in a browser. Ask them to run this in their own terminal:

```bash
flight-rules auth login jira
```

If they ask you to run it instead, run it only with their approval, and show them the printed address. It waits up to 10 minutes, so run it in the background or with a time limit that long. You have no terminal for input, so they cannot paste the address and the command cannot ask which site. Over SSH, they have to run it themselves.

If it lists several sites and saves nothing, run it again with `--site <host>`. Then run `flight-rules auth status` again, and read its warnings. `flight-rules doc jira-sign-in` covers SSH, keychains and failures.

**API token.** Tell the user:

> "To sign in with an API token instead, create one (id.atlassian.com → Security → API tokens) and export it, for example:
> ```bash
> export JIRA_TOKEN=your_atlassian_api_token
> ```
> The same token works for Jira, Jira Product Discovery, and Confluence. If something else provides you a short-lived OAuth token, export `JIRA_OAUTH_TOKEN_FILE` or `JIRA_OAUTH_TOKEN` instead."

Stop if no token variable is set and `flight-rules auth status` does not exit 0.

A service account's own API token also goes through Atlassian's gateway, so it belongs in `JIRA_OAUTH_TOKEN`, not `JIRA_TOKEN`, and needs the cloud id.

An OAuth token, and a service account's token, needs scopes. The flight-rules README lists them under [Jira scopes](https://github.com/Good-Ground-Collective/flight-rules#jira-scopes) and [Confluence scopes](https://github.com/Good-Ground-Collective/flight-rules#confluence-scopes), and says which were tested.

`JIRA_EMAIL` is only for API tokens. It does not need to be exported: Step 4 asks for the email and writes it to the config as `jiraEmail`. When `JIRA_EMAIL` is set, it overrides the config value, so offer it as the default answer in Step 4.

`JIRA_REPORTER_ACCOUNT_ID` is optional and is not a sign-in setting. While it is set, Jira tickets, epics and ideas are created with that Atlassian account as reporter. Where Jira refuses the reporter, the work is still created, its description says who asked, and the output warns. It is set by whatever starts a run on someone's behalf; do not write it to any config file or ask for it here.

## Step 4 (Jira): Collect configuration

Ask each question in order, one at a time.

**Host** (unless Step 3 wrote it)
> "What's your Atlassian Cloud host? Just the domain, e.g. `acme.atlassian.net`."

**Atlassian email** (API token only)
> "Which Atlassian account email does the API token belong to?"

Offer `$JIRA_EMAIL` as the default when it is set.

**Cloud id** (OAuth token only, when `JIRA_CLOUD_ID` is not set)
Do not ask. Read it from the site, which needs no login:

```bash
curl -s https://<host>/_edge/tenant_info
```

**Jira project key**
> "Which Jira project key will hold epics and tickets? (e.g. `PROJ`)"

**GitHub repository**
> "Which GitHub repository does the code live in? (`owner/repo`)"

Ask this even though the tracker is Jira: pull requests always land on GitHub, and `flight-rules pr create` throws before parsing its options when `repo` is absent. Suggest `gh repo view --json nameWithOwner --jq .nameWithOwner` as the default if the user is unsure.

**JPD project key**
> "Which Jira Product Discovery project holds initiatives (Ideas)? (e.g. `DISC`) — hit enter to skip if you're not using JPD yet."

**RFC storage**
> "Where should RFCs be saved — locally in this project's `rfcs/` folder, or in a shared global RFC repository?"

- If local: no follow-up needed.
- If global: ask for the absolute path to the RFC repository.

**Default labels** (optional)
> "Any default labels to apply to every issue created from this project? Hit enter to skip."

**QA lane** (optional)
> "Will this repo use the QA lane (`capture-evidence`, `reproduce-bug`, `verify-ticket`)?"

Remember the answer for Step 7.

## Step 5 (Jira): Write the config

Jira identifies *work* by project keys, but `repo` is still required, because pull requests land on GitHub whichever tracker holds the tickets. Write each answer with `flight-rules config set`, using the scopes from **Where config lives**:

```bash
flight-rules config set tracker jira --scope user
flight-rules config set jiraHost <host> --scope user
flight-rules config set jiraEmail <email> --scope user             # API token only
flight-rules config set jiraCloudId <cloud id> --scope user        # OAuth token only
flight-rules config set jiraProject <project key> --scope user
flight-rules config set jpdProject <jpd project key> --scope user   # only if given
flight-rules config set rfcStorage <local|global> --scope user
flight-rules config set rfcStoragePath <path> --scope user          # global storage only
flight-rules config set repo <owner/repo> --scope project
```

- Skip any key Step 0 showed is already set to the right value.
- If this repository uses a different Jira project from the user's other repositories, write `jiraProject` with `--scope project` instead.
- Add `defaultLabels` only if the user provided labels.
- With the saved login, write neither `jiraEmail` nor `jiraCloudId`.

A token stays in the environment or in its file, and the saved login stays where `flight-rules auth login jira` put it. Never write a token into any config file.

## Step 6 (Jira): Smoke test

Run:

```bash
flight-rules check
```

- If the JSON report shows `"ok": true`: setup is complete. Tell the user:
  > "Setup complete. `flight-rules` is configured for Jira project `<project key>`. Try `/new` to start your first piece of work."
- If a check fails, show the report and explain by failed check:
  - `credentials` — the detail names the sign-in in use, the variable holding it, and what is missing. With nobody signed in and no token variable set, it names the variables and `flight-rules auth login jira`. A saved login that does not cover `jiraHost` fails here and says so.
  - `github:sign-in` — informational, and never fails the check. With Jira it names the sign-in for pull requests only.
  - `reachable` — under an API token, 401 means the token/email pair is wrong. Under an OAuth token, 401 means the token has expired or lacks a scope. Under the saved login, `The Jira login has ended` means sign in again, and `The Jira sign-in service could not renew the login` means the service is unavailable, so try again later. 404 means the host or project key is wrong; a network error means the host domain is unreachable.
  - `jira:token-file-mode` — other users can access the token file; the remedy fixes it. It does not fail the check.
  - `jira:cloud-id` — the cloud id belongs to another site than `jiraHost`. It does not fail the check, but requests will go to the wrong site, so fix it.
  - `config` — the config file was written incorrectly; show the file and offer to fix it.

---

## Workflow readiness after configuration

Run `flight-rules check --workflow <workflow-name>` from the active checkout when checking a selected workflow. It checks configuration, tools, connectivity and the workflow’s repository or QA prerequisites. No runtime evidence file is required. Confirm the named workers are exposed by the native harness; permissions and scheduling remain the harness’s responsibility.

Show failed required checks with their code and remedy. Authentication, connectivity and permission errors are distinct; a connection refusal alone does not identify a sandbox. Remote reads and account push entitlement cannot guarantee a later push. For a Codex sandbox restriction, use the Codex troubleshooting guidance in `flight-rules doc native-installation`. In unattended workflows, return the failure without prompting.

## Step 7: Scaffold the QA instructions

This step is shared by both branches and does not depend on the tracker. If the user declined the QA lane in Step 4, skip this step.

Run:

```bash
flight-rules qa instructions
```

If it reports `"found": true` with no `"legacy": true` source, QA instructions already exist; show their paths and stop.

If a source carries `"legacy": true`, the repo still has an old QA recipe. Offer to move its content into a `QA.md` at the repo root, rewritten as plain prose.

Otherwise ask:

> "Where should the QA instructions live — a `QA.md` at the repo root, or a `## QA` section in `AGENTS.md`?"

Write the chosen file from this template, filling in what the user already told you and leaving the rest for them:

```markdown
## QA

<!-- How an agent verifies work in this repo. Freeform; see the flight-rules docs/qa-instructions.md for suggested topics. Never put a secret here. -->

Kinds of verification: <web UI, API, Salesforce org, AWS account, CLI…>

Environments: <name — URL>, default <name>.

Access: <which environment variables or secrets-manager items hold credentials, and what a human must supply>.

Login and auth workarounds: <entry URL, selectors, SSO bypass>.

Traps: <rules that make a check look right when it is wrong>.

Visible surfaces: <which page shows which backend change>.
```

In a `QA.md`, use `# QA` as the top heading. Subprojects that verify differently can add their own `QA.md` later; the nearest one wins. Tell the user which parts they must fill in before a capture can run: environments and access.

Re-run `flight-rules qa instructions`. It reports the new source.
