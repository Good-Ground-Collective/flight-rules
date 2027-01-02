# Working as a GitHub App

flight-rules can send everything an agent does through it to GitHub as a GitHub App you own, so ticket comments, pull requests, thread replies and commits read as the app's bot rather than as you. This guide covers creating the app once, installing it, configuring flight-rules and confirming it works.

## What changes and what stays yours

Once an app identity is configured, these commands act as the app:

- commits, merges and pushes made with `flight-rules git`, which are signed by GitHub on push and credit you as co-author;
- pull request work, including `flight-rules pr create`, comments, thread replies and merges;
- ticket, comment, label and project writes on a GitHub tracker.

Some work still runs as you:

- raw `gh` and `git` commands an agent runs outside flight-rules;
- the pull request that `draft-request-for-comments` opens for an RFC;
- anything run with `--as me`.

With no app configured, every command behaves as it always has.

## Create the app

1. In your organization settings, open Developer settings, then GitHub Apps, then New GitHub App.
2. Name it. The name becomes the slug and the bot's login, `<slug>[bot]`.
3. Untick Active under Webhook. flight-rules never receives events.
4. Under Where can this GitHub App be installed, choose Only on this account.
5. Set these repository, organization and account permissions, and nothing broader:

| Permission | Level | Why |
| --- | --- | --- |
| Contents | write | commits, refs, Update branch |
| Pull requests | write | PRs, comments, thread replies, merge |
| Issues | write | tickets, comments, labels |
| Actions | write | `pr rerun-review` |
| Workflows | write | a push that changes `.github/workflows` |
| Discussions | write | `tdd create` on GitHub |
| Checks | read | PR signals |
| Commit statuses | read | `statusCheckRollup` |
| Metadata | read | every repository call |
| Organization projects | write | initiatives (GitHub Projects) |
| Members | read | team reviewers and user lookups |

6. Create the app, note its App ID, and under Private keys choose Generate a private key. GitHub downloads a PKCS#1 `.pem` file.

## Install it

From the app's settings, choose Install App and select the organization. Choose Only select repositories and pick every repository agents will work in. When you change the app's permissions later, accept the update on each installation, or the new permissions do not take effect.

## Store the key and configure flight-rules

Keep the key outside any repository and make it readable only by you:

```bash
chmod 600 <path-to-key>.pem
```

flight-rules refuses a key that is not a regular file with mode 0600 or 0400. Then store the app's details in user scope. The key's path is a setting; the key itself is never copied. Project scope refuses it, because project config is committed.

```bash
flight-rules config set githubAppId <app-id> --scope user
flight-rules config set githubAppSlug <app-slug> --scope user
flight-rules config set githubAppPrivateKeyPath <path-to-key>.pem --scope user
flight-rules config set coAuthorName <your-name> --scope user
flight-rules config set coAuthorEmail <your-email> --scope user
```

The co-author is you: commits and squash merges made as the app end with a `Co-authored-by` line for you, so your name stays on the work. The path may start with `~/`.

## Use a ready-made token instead

When something else holds the key and hands you short-lived installation tokens, put the token in the environment and flight-rules never reads a key:

- `FLIGHT_RULES_GITHUB_APP_TOKEN` is the installation token. It overrides the key.
- `FLIGHT_RULES_GITHUB_APP_TOKEN_FILE` is the path of a file holding the installation token. It overrides both `FLIGHT_RULES_GITHUB_APP_TOKEN` and the key.
- `FLIGHT_RULES_GITHUB_APP_SLUG` is the app's slug, needed when `githubAppSlug` is not configured, because a token cannot say which app it belongs to.

Installation tokens expire after an hour. For a session that runs longer, use the token file: flight-rules reads it each time it needs a token, so whoever started the session can rewrite it before the token expires. Keep the file readable only by you (mode 0600), and replace it by writing a new file and renaming it over the old one, so a read never sees half a token. A missing or empty file is an error; flight-rules does not fall back to the other variable or the key.

A supplied token cannot list its own permissions, so `flight-rules check` cannot verify them. It confirms the token can read the repository, and reports the permissions check as advisory.

With a token file, `identity:key-mode` checks the token file's mode in place of the key's. It reports a file that group or other users can access, with `chmod 600` as the remedy. This check is advisory, so it does not fail `flight-rules check`.

## Verify

```bash
flight-rules check
flight-rules whoami
```

`flight-rules check` adds four checks when an identity is configured:

| Check | Fails when |
| --- | --- |
| `identity:key-mode` | the key is not a regular file of mode 0600 or 0400; the remedy is `chmod 600 <path>`. With a token file, group or other users can access that file (advisory) |
| `identity:token` | GitHub will not mint an installation token; the cause is shown with credentials removed |
| `identity:installation` | the app is not installed on the repository |
| `identity:permissions` | a required permission from the table above is missing or too low; the detail lists each, for example `missing: discussions:write, members:read` |

`flight-rules check` also reports `github:sign-in`, which names the app for both the tracker and pull requests; `flight-rules --as me check` names your own sign-ins instead.

With the app active, the `credentials` check no longer needs `GITHUB_TOKEN`, and `tools:gh-push` is not run: its repository query does not report push entitlement for an installation token, so `identity:permissions` (Contents write) stands in for it. `tools:gh-auth` is still required as the app: raw `gh` runs as the owner, not the app, so the owner still needs a `gh` login (or `GH_TOKEN`/`GITHUB_TOKEN`) for the commands that shell out to it. In particular, `pr create --attach` needs it: the app opens the pull request, then every attachment is uploaded in a single call by the owner's own `gh` login (a `gh` keyring login, or `GH_TOKEN`/`GITHUB_TOKEN` inherited unchanged), because GitHub's upload endpoint rejects installation tokens. `pr comment --attach` still fails as the app. The `identity:token` check mints a short-lived installation token, which is cached and reused by later commands. `flight-rules whoami` prints who commands act as.

## Probe signing on a scratch branch

GitHub signs the commits flight-rules recreates through its API, and the push is refused if any commit would come out unsigned. Whether GitHub also signs a merge commit made the same way is worth confirming once, on a test repository where the app is installed:

```bash
git switch -c scratch/app-identity-probe
flight-rules git commit
flight-rules git merge main
flight-rules git push
```

Make a small change before the commit and let the branch fall behind `main` before the merge. After the push, open both commits on GitHub and confirm each shows Verified and is authored by the bot.

If the merge commit is refused with `SignedPushUnsignedError`, that is the safe outcome: nothing unsigned is pushed. Bring branches that are behind their base up to date with GitHub's own update instead, which GitHub signs:

```bash
flight-rules pr update-branch <number>
```

Then confirm attachments and replies work. Open a pull request from the scratch branch with an attachment, then reply on one of its review threads. The app opens the pull request and your own `gh` login uploads the attachments afterwards in one `gh pr edit --attach` call; if that call fails, every attachment is reported as `AttachmentsNotSent` with the reason and the command exits non-zero. Replies use the installation token:

```bash
flight-rules pr create --type chore --scope probe --description "app identity probe" --why "confirm uploads" --what "scratch change" --attach <path>#<caption> --base main --head scratch/app-identity-probe
flight-rules pr threads <number>
flight-rules pr thread-reply <thread-id> --body "probe reply"
```

Delete the scratch branch and pull request when you are done.

## Act as yourself

Add `--as me` before the command to act as yourself for that one command. It uses your own `GITHUB_TOKEN`, or the `gh` login when that is unset, and your git identity, so it is also how you force-push, which the app identity refuses:

```bash
flight-rules --as me git push --force
```
