# Mission marker

A mission is a session working an epic or an initiative until its tickets are done. The mission Stop hook must act only in sessions that started one, and leave every other session alone. The marker is how it tells them apart.

A skill can't pass the hook a session id: skills never see one, and handing one over would tie them to a host. So the skill announces the mission with a command, and a hook that does see the session id records it.

## Commands

```sh
flight-rules mission start epic <id>
flight-rules mission start initiative <id>
flight-rules mission stop
```

Each validates its arguments and prints a one-line JSON acknowledgement, such as `{"mission":"started","scope":"epic","id":"352"}` or `{"mission":"stopped"}`. They never read or write a marker.

## Where the marker lives

`$XDG_STATE_HOME/flight-rules/missions/` (default `~/.local/state/flight-rules/missions/`), one file per session named `<harness>-<session_id>.json`, with every character outside `[A-Za-z0-9._-]` replaced by `_`. Each write goes to a temp file in the same folder and is renamed into place, so a reader never sees a partial marker.

```json
{
  "v": 1,
  "harness": "claude-code",
  "sessionId": "fb8583e4-97fb-4c10-83a9-5decbb6e3fe9",
  "scope": "epic",
  "id": "352",
  "repositoryRoot": "/Users/me/Developer/repo",
  "startedAt": "2026-12-06T14:00:00Z",
  "consecutiveBlocks": 0,
  "lastFingerprint": null
}
```

| Field | Source |
| --- | --- |
| `harness` | `claude-code` or `codex`, from the hook registration. |
| `sessionId` | `session_id` from the hook payload. |
| `scope`, `id` | The arguments of `mission start`. |
| `repositoryRoot` | The git top level of the payload's `cwd`. |
| `consecutiveBlocks`, `lastFingerprint` | The Stop hook's loop guard. They start at `0` and `null`. |

## What writes and removes it

`flight-rules hook mission-marker --harness <claude-code|codex>` runs after every shell tool call (PostToolUse). It reads the command from the payload and acts only when a successful call ran one of the mission commands, alone or as one segment of a compound command. Text inside quotes or a heredoc doesn't count.

The hook sees only the overall exit status, so in a compound command a mission command counts only when that status implies it ran and succeeded: the command line has no `||`, and only `&&` follows the mission command. One in a pipeline, backgrounded, or followed by `;` or a newline is ignored. Several qualifying commands apply in order, so the last one decides the marker.

| Shell command | Effect |
| --- | --- |
| `flight-rules mission start <scope> <id>` | Writes the session's marker, replacing any earlier one. |
| `flight-rules mission stop` | Removes the session's marker. |

The hook changes nothing, prints nothing and never blocks when:

- the payload carries `agent_id`, because a sub-agent never starts or ends the parent's mission;
- the command is anything else;
- the command failed, by a non-zero exit code or an error flag;
- the payload is not valid JSON or lacks a session id or a shell command;
- `cwd` is not inside a git repository, so there is no `repositoryRoot` to record.

## Sessions without a marker

A session that never ran `flight-rules mission start` has no file, so the Stop hook finds nothing and does nothing. Markers are never created for a session by anything else.

# Mission Stop hook

`flight-rules hook mission-stop --harness <claude-code|codex>` runs when the session is about to stop (Stop). It is registered in `hooks/hooks.json` and `adapters/codex/hooks.json` with a 30 second timeout and no `if` field: a Claude Code hook with an `if` on a non-tool event never runs.

## When it blocks and allows

With no marker for the payload's `session_id`, or with an `agent_id` in the payload (a sub-agent's turn), the hook prints nothing and exits 0 before it loads config, builds a tracker or touches the network. With a marker it computes mission status in-process for the marker's scope and id, with config, tracker and git resolved for the marker's `repositoryRoot` rather than the hook's working directory.

| Mission status | Result |
| --- | --- |
| `next` has `start`, `merge`, `remediate` or `close` | Blocks: prints `{"decision":"block","reason":"…"}` and exit 0. |
| `next` is empty: only `wait`, `human` or `blocked` items remain | Allows: prints nothing. |
| `complete` is true | Allows and removes the marker. |

The reason names up to five items as `#<ticket> <action>`, one per line, and says to run them before stopping. Items are listed mergeable first, then in-flight (`remediate`, `close`), then startable, and within each bucket in the order mission status reports them. When more than five qualify the reason says how many more there are. Running workers show as `wait` items, so the hook does not read `background_tasks`.

## Loop guard

The marker stores a fingerprint of the next items (every ticket and action that can move, not just the five listed) and a count of consecutive blocks. An unchanged fingerprint increments the count; a changed one starts it again at one. After 3 consecutive blocks with an unchanged fingerprint the hook allows the stop and resets the count, so an item that cannot actually move never traps the session. A status with nothing to run also resets the guard.

## Failing open

The hook allows the stop, printing nothing and exiting 0, on any error: a malformed or non-Stop payload, invalid JSON, a missing config or credentials, a tracker or git failure, a marker it cannot update, or mission status taking longer than its 20 second in-process deadline. A failed status leaves the marker's loop guard as it was. The command ends its process as soon as it has written its answer, so a tracker or `gh` call still in flight at the deadline never holds the session until the host's 30 second timeout. `--deadline-ms <ms>` overrides the 20 second deadline (default 20000); a value that is not a positive integer allows the stop.

## Host limits

Claude Code caps consecutive Stop-hook continuations at 8 and resets the count on each tool call. `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` changes the cap. The hook's own guard of 3 is lower, so it is the one that normally ends a stuck loop. Codex documents no cap, which is why the hook carries its own.

Claude Code's Stop payload carries `session_id`, `stop_hook_active`, `cwd` and `background_tasks`; Codex's carries `session_id`, `turn_id` and `stop_hook_active`. The hook reads only `session_id` and the event name. Both hosts accept the block decision on stdout with exit 0.
