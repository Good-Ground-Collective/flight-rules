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
