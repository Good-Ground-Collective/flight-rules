# Tool route

When the session has the tool for a command, use the tool. Otherwise run the command. A session has a tool when it is listed or loadable.

Skills are written as commands. Both routes write to the same tracker, so a skill may mix them. This differs from questions, which [stay on one route](./human-interaction.md).

In an SDK session, the prompt's "Operations instead of the shell" section wins over this document.

## Tool names

A tool is named as its command with hyphens: `flight-rules ticket create` is `ticket-create`. Each host adds its own prefix, so this document gives the name without one.

## When the command stays

- **Another checkout.** A tool works in the checkout its server was started in. For another checkout, run the command there, or give a `pr` command `--repository`. The `repository` field of a ticket tool is where the ticket's work belongs, not the checkout to work in.
- **`--tracker` or `--as`.** A call that needs either one is a command.
- **`mission status`.** The `mission-status` tool does not read the stored mission run, so it lacks the go-ahead and settled list that the command gives, and does not apply them.
- **A file outside the checkout.** A tool attaches only files inside its checkout. For another file, run the command from a folder that holds it.
- **A fixed tools list.** An agent with its own `tools` list uses the commands.
- **A tool you can't use.** When the session lacks a tool, or the server does not allow it, run the command. When a person declines the call, that is their answer: don't do the same thing by command.

## Tools the plugin withholds

The Claude Code plugin's server does not offer these. Use their commands.

- `pr-merge`
- `pr-thread-resolve`
- `epic-close`

## Input

A field is the option or argument in camel case: `--epic-id` is `epicId`.

- A comma list or a repeated option is an array.
- A body is text. For `--body-file`, read the file and pass what it holds.
- A flag is `true` or `false`.
- A pull request `number` is a number, not text.
- Leave out `metadata` and `kindInferred`. No command has an option for them.

These fields have other names:

| Command | Option or argument | Field |
| --- | --- | --- |
| `epic create`, `epic edit`, `initiative create`, `initiative edit`, `ticket create`, `ticket edit`, `ticket comment`, `tdd create`, `tdd edit`, `tdd comment`, `pr comment`, `pr edit`, `pr thread-reply` | `--body-file` | `body` |
| `ticket block`, `ticket unblock` | `<id>` | `ticketId` |
| `ticket block`, `ticket unblock` | `--by` | `blockerId` |
| `ticket block` | `--cross-epic-reason` | `reason` |
| `ticket status` | `--to` | `status` |
| `epic link-initiative` | `--initiative` | `initiativeId` |
| `pr threads`, `pr thread-resolve` | `--trusted-author` | `trustedAuthors` |

## Results

A result has a `status` of `success`, `partial` or `error`. What the command prints is in `data`, so a new ticket's id is `data.id`. A `partial` or `error` result says what failed in `error`.

For a create of a ticket, epic, initiative or technical design, `partial` means the node exists and something after it failed. Don't create it again. Finish what is left, using `data.id`.

For an edit, `partial` means some of the writes may have landed. Read the node, then redo only what is missing.

For any other tool, read `error` to learn what was left undone. A blocked `pr-merge` is `partial` and merged nothing.

Warnings that a command writes to standard error are in `data.warnings`, or in `data.warning` or `data.ticketWarning` from a `pr` tool. For `ticket block`, they are all the command prints.

A dependency cycle makes `epic plan`, `epic review-plan`, `initiative plan`, `initiative review-plan` and `mission status` exit with an error. The matching tool does not fail, so read `data.cycles`.

A write that gives no answer may still have happened. Read the node, or its parent after a create, before you try again by either route.

## Commands with no tool

Run these as commands. A server started without `--tools` offers tools for some of them, but skills still use the command.

- `doc`, `charter`, `check`, `whoami`, `mcp`
- `config path`, `config show`, `config set`, `config unset`
- `git commit`, `git checkout`, `git push`, `git merge`, `git raw`, `git force-grant`
- `branch-name`, `commit-message`, `repository locate`
- `worktree add`, `worktree list`, `worktree remove`, `worktree sweep`, `worktree prune`
- `qa instructions`, `qa evidence-dir`, `qa validate-evidence`, `qa recipe`
- `review schema`, `review validate`, `review render`, `review state`, `review context`, `review plan`
- `rfc dir`, `rfc next-id`
- `mission start`, `mission settle`, `mission hold`, `mission unhold`, `mission stop`, `mission lease acquire`, `mission lease release`, `mission question add`, `mission question list`, `mission question close`
- `ask`, `show`, `comments`
- `auth login`, `auth status`, `auth logout`
- `agents status`, `agents install`
- `hook pre-bash`, `hook subagent-status`, `hook mission-marker`, `hook mission-stop`, `hook plugin-version`
