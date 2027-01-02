const commandGroups = new Set(["agents", "auth", "config", "epic", "git", "hook", "initiative", "mission", "pr", "qa", "repository", "review", "rfc", "tdd", "ticket", "users", "worktree"]);

/**
 * The operation a command line's words name, written as the MCP tool of the same
 * work is: `ticket create …` is `ticket-create`. It imports nothing, because a
 * copy of it runs beside the wrapper in the plugin copy.
 */
export function operationName([first = "", second]) {
  return commandGroups.has(first) && second !== undefined && !second.startsWith("-") ? `${first}-${second}` : first;
}
