# Commit Guard

The plugin ships a `PreToolUse` hook (`hooks/hooks.json`) that stops an agent from committing with raw `git commit` in a repo that uses flight-rules. Commits made that way skip the conventional subject, the body, and the version trailers that `flight-rules git commit` writes, and a squash merge of such commits produces a PR body that is only trailers.

## When it fires

`hooks/hooks.json` sends a Bash call to the hook when the command matches `git *`, `gh pr *` or `*flight-rules*`. The commit guard then blocks the call when all of these hold:

- Some part of the command is `git … commit`, including after `&&`, `;`, a pipe, or inside a subshell, and with global options such as `-C dir` before `commit`.
- The commit writes a message: it does not pass `--no-edit`. Finishing a merge or `git commit --amend --no-edit` is allowed.
- The project has its own flight-rules config: a `project` or `local` settings layer, or a config file. The hook asks the same store as `flight-rules config show`, looking in the directory the commit runs in, which follows `cd`, `pushd` and `git -C` through the command, and in `$CLAUDE_PROJECT_DIR` (else the payload's `cwd`) when the command does not change directory. Config at `user` scope alone does not count, because it applies to every repo on the machine.
- The command does not set `FLIGHT_RULES_RAW_GIT=1` (see [the human fallback](#human-fallback-flight_rules_raw_git)).

Only message-writing `git commit` calls are guarded. `git push`, `git merge`, `git reset` and `--no-edit` commits are never blocked, so none of them needs a bypass.

A blocked call does not run. Claude receives the reason, which lists the CLI commands to use instead and normally retries through them:

```bash
flight-rules git commit --type <type> --scope <scope> --description "<subject>" --body-file <path-to-body.md> --all
flight-rules git commit --amend --type <type> --scope <scope> --description "<subject>"
flight-rules git merge <ref>
flight-rules git raw --reason "<why>" -- <git args>
```

### Committing a message written by the CLI

Where a harness only allows plain git, the agent can build the message with `flight-rules commit-message` and commit that file with `git commit -F <path>`. The guard lets the commit through when the `-F` (or `--file`) file exists and carries the CLI's `Flight-Rules-Version` trailer. It finds the file with these rules:

- An absolute path is used as written. A relative path is resolved against the directory the command starts in, moved by each `-C` option in order.
- `$NAME` and `${NAME}` expand from assignments earlier in the same command, then from the hook's own environment. A variable set by an earlier Bash call is not visible to the hook, so the agent must inline the absolute path.
- A path that depends on an unknown variable, a command substitution, or standard input (`-F -`) cannot be located. The commit is treated as hand-written and blocked.
- Heredoc bodies are not scanned. Text inside one is never read as a command, and a message file written by a heredoc in the same command does not exist yet when the hook looks, so that commit is blocked.

## Raw git

`flight-rules git raw --reason "<why>" -- <git args>` runs git as given when the CLI cannot express the operation. The reason must be one non-empty line. For `git commit` and `git merge` calls with `-m` or `-F`, the CLI:

- strips Claude's attribution lines from the message; a `-F` file is read and copied to a temporary file, never edited;
- adds a `Flight-Rules-Raw: <reason>` trailer to the commit (for a merge message, as a trailing paragraph).

Reused messages (`-c`, `-C`, `--fixup`, `--squash`, `--amend` with no message flag) are left as they are, and so is every subcommand that writes no message. A subcommand other than commit and merge runs unchanged, with a note on stderr that plain git is fine.

To count how often raw git was used, run `git log --grep=Flight-Rules-Raw`.

## Force

Force is a human decision, enforced by a second check in the same pre-bash hook (`src/hooks/force-gate/force-gate.ts`). Force exists only in the CLI, as `flight-rules git push --force` and `flight-rules git commit --amend --force`; the gate covers those Bash calls. Neither the MCP `git-push` nor the MCP `git-commit` tool takes a `force` input.

- `flight-rules git push --force` pushes with `--force-with-lease`. `flight-rules git commit --amend --force` skips the published and merge-commit safety check. In either case the hook answers `ask`, so Claude Code shows its permission prompt and the human approves or refuses that one call.
- To stop the prompts for a while, the human runs `! flight-rules git force-grant --hours <n>` in the session. `--hours` takes 1 to 24 and defaults to 8. `! flight-rules git force-grant --revoke` ends the grant.
- Any agent call that runs `force-grant` is denied. A grant only means something when the human made it.
- A grant is stored in `<git-common-dir>/flight-rules/force-grant.json`, so the main checkout and every linked worktree share it. The hook looks it up in the repo the command runs in (the payload's `cwd`), falling back to `$CLAUDE_PROJECT_DIR`. A grant whose expiry is more than 24 hours ahead is ignored.
- The hook sees through wrappers when it looks for these commands: `env`, `sudo`, `npx`, `bash -c`, `eval`, `node …/flight-rules.mjs`, and similar prefixes such as `nice`, `xargs`, `time`, `command`, `exec` and `nohup`.

## Human fallback: FLIGHT_RULES_RAW_GIT

In your own terminal, or in a script, prefixing a command with `FLIGHT_RULES_RAW_GIT=1` (or exporting it earlier in the same command) makes the guard stand aside. The variable is still honoured so existing scripts keep working, but it is not advertised to agents: `git raw` does the same job and records why. Agents should not use it.

## Limits

Both checks are guard rails against mistakes, not a security boundary. An agent with shell access could still write the force grant file directly, or run git in a way the hook cannot see. The 24-hour cap on a grant's expiry exists for that reason: a hand-written grant cannot last long.

Command parsing is best-effort. The hook does not see commits made inside a script the command runs, through a shell alias, or by a tool other than Bash. Any failure inside the hook (unreadable stdin, invalid settings JSON) allows the command, so the guard can never break the shell. The hook only changes how agents commit; your own terminal is unaffected.

The shell parser has known misreadings:

- ANSI-C quoting such as `$'it\'s'` ends the quote early at the escaped quote, which can hide a later command.
- Text inside a double-quoted `$(…)` is not scanned for commands.
- `$((1<<2))` is read as a heredoc marker.

## Attribution stripping

The same hook removes Claude Code's attribution from commit messages and PR bodies, in every repo, not only flight-rules ones. It rewrites `git commit`, `gh pr create`, `gh pr edit`, and `flight-rules git commit` / `pr create` commands before they run, dropping whole lines that are:

- `Co-Authored-By:` naming Claude or an `anthropic.com` address (human co-authors are kept),
- `Claude-Session: …`,
- a bare `https://claude.ai/code/session_…` link.

The rewrite carries no permission decision, so the command still goes through the normal permission flow. `flight-rules git commit` also drops these lines from `--body`, `--body-file`, and `--footer` itself, which covers a body written to a file the hook cannot see. A message written to a file and committed with raw `git commit -F <file>` keeps them; the guard sends those commits to the CLI in flight-rules repos anyway.

The pull request operations `pr-create`, `pr-edit`, `pr-comment` and `pr-thread-reply` remove the same lines from titles and bodies themselves (and from `pr-create`'s description, why, what and OTS text), so text from the command line, a `--body-file` or an MCP call is covered. Text that is blank, as written or once those lines are gone, is rejected with the reason and nothing is posted; a `pr-comment` with attachments is still posted without text.

To stop Claude Code adding them in the first place, set this in `~/.claude/settings.json`:

```json
{ "attribution": { "commit": "", "pr": "", "sessionUrl": false } }
```
