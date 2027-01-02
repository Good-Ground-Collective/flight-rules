# MCP server

`flight-rules mcp` serves completed flight-rules operations and canonical instructions over the official TypeScript MCP server. The stdio transport keeps standard output for protocol messages and writes launch diagnostics to standard error.

The default launch grants allow operations composed only of `read`, `process`, and `network` effects. Operations with a `write` effect are denied unless the launch grants `write` or names that operation with `--allow-operation`. Config writes also require a matching `--allow-config-scope` value. Config writes are confined to the launch checkout. The checkout is the folder the command starts in, or the one named by `--cwd <path>`; other paths on the command line are still read from the folder the command starts in. A request cannot add grants or select a different checkout. The server captures the checkout's directory identity at launch and rejects tool calls while that path is moved or replaced, including replacement by a symlink.

For example, allow a local configuration edit in the checkout's project scope:

```sh
flight-rules mcp --allow-operation config-set --allow-config-scope project
```

Without `--tools`, the server publishes one MCP tool for each shared core operation. Some CLI commands are transport exclusions and have no tool: the MCP launcher (`mcp`), raw host git (`git raw`), the git force grant (`git force-grant`), the `worktree` commands, the host hooks (`hook`), the session-bound commands (`ask`, `show`, `comments` and the local mission bookkeeping: `mission start`, `settle`, `hold`, `unhold`, `stop`, `lease` and `question`) and agent registration (`agents`). Each call goes through the shared input and output schemas and returns structured data with a text representation. An operation failure returns its domain error name and message without terminating the server. The route inventory and tests reject new unclassified routes.

The review tools can bind trusted authority when the server starts. Pass `--review-ref` followed by the full 40-character commit SHA to enable `review-context`; the server reads review guidance from that committed tree even when the working copy has changed. Without a trusted ref, the server still starts and `review-context` returns `MissingTrustedReviewRefError`. A malformed ref or malformed owner mapping prevents stdio startup.

For decision authorization, `--review-owners-file` accepts a JSON object mapping each decision-owner role to its approved GitHub logins, and `--require-review-mapping` rejects decisions for roles without a mapping:

```sh
flight-rules mcp \
  --review-ref 0123456789abcdef0123456789abcdef01234567 \
  --review-owners-file ./review-owners.json \
  --require-review-mapping
```

```json
{
  "security owner": ["trusted-reviewer"]
}
```

These values are validated launch configuration, also available through `StdioFlightRulesMcpTransport` props. MCP tool arguments cannot change the trusted ref, owner map, or mapping requirement; `review-plan` uses the host configuration through the shared review verifier.

The `flight-rules://skills/<name>` resources return the canonical skill Markdown. The `flight-rules://agents/<name>` resources return each named registration's canonical prompt body; role metadata and variant settings remain separate. Reading an instruction resource supplies context only; it does not invoke a skill or dispatch an agent.

The MCP SDK supports modern protocol discovery and the legacy initialize exchange. Cancellation prevents a late protocol reply, but an operation already in progress may finish because shared domain services do not accept abort signals. Cancellation cannot undo a completed file, Git, or remote mutation. Closing standard input requests graceful shutdown.

Each tool's description names the command it does the same work as. [Tool route](tool-route.md) says when a skill uses the tool and when it runs the command.

## The Claude Code plugin

Installing the [Claude Code plugin](native-plugin-packages.md) registers this server under the name `flight-rules`, so there is nothing to add by hand. It runs with `node`, and the `flight-rules` command does not have to be on your own PATH. The server works on the project the session was opened in, and offers every tracker and pull request tool except `pr-merge`, `pr-thread-resolve` and `epic-close`.

Those three are left out because the server's grants are given when it starts, not by a person each time. Merging a pull request and closing an epic can't be undone, and `pr-thread-resolve` has an input that skips its own rules. The skills use the command line for them.

The server inherits its credentials from Claude Code, so export tokens such as `GITHUB_TOKEN` or `JIRA_TOKEN` in the environment Claude Code starts with. With no Jira token variable set, the `mcp` command uses the saved Jira login ([Signing in to Jira](./jira-sign-in.md)). The server doesn't use the `gh` login for the GitHub tracker; the pull request tools run `gh`, which has to be installed. After a failed start, fix the cause, then choose Reconnect for the server in `/mcp`.

## Tracker and pull request tools only

`--tools` limits the server to one or both of two groups: `tracker` (tickets, epics, initiatives, technical designs, users and mission status) and `pr` (pull requests). The server then lists only what it will run: the group's tools that only read, plus each write named with `--allow-operation`. It does not publish the skill and agent resources.

```sh
flight-rules mcp --tools tracker pr --allow-operation ticket-comment --allow-operation pr-create
```

The launch fails if `--allow-operation` names an id outside the chosen groups, or if `--allow-effect write` is also given.

With `--tools`, only the tools that edit, close, remove or merge are marked destructive, so a host can ask for approval. Without it, every tool that writes is marked destructive.
