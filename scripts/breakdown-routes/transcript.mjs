import { pluginToolPrefix } from "./plugin-tools.mjs";

const claudeDenial = /requested permissions|haven't granted|Permission to use .+ has been denied|don't ask mode|This command requires approval/i;

const serverRefusal = /No such tool available|Tool \S+ not found|Access denied for operation/i;

const events = (text) =>
  text.split("\n").filter((line) => line.startsWith("{")).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });

const resultText = (content) =>
  Array.isArray(content) ? content.map((block) => block.text ?? "").join("\n") : String(content ?? "");

const reportsFailure = (text) => {
  try {
    return ["error", "partial"].includes(JSON.parse(text).status);
  } catch {
    return false;
  }
};

const refusal = (use, result) => {
  if (!result?.is_error) return null;
  const text = resultText(result.content);
  if (use.name.startsWith(pluginToolPrefix) && serverRefusal.test(text)) return "flight-rules server";
  return claudeDenial.test(text) ? "Claude permissions" : null;
};

/**
 * Reads one session's stream-json: its calls of the flight-rules tools, its tool
 * uses and subagents, and what was refused. The flight-rules commands are not
 * read from here, because a script the session writes can run them unseen.
 */
export function readTranscript(text) {
  const all = events(text);
  const blocks = all.flatMap((event) => (Array.isArray(event.message?.content) ? event.message.content : []));
  const uses = blocks.filter((block) => block.type === "tool_use");
  const results = new Map(blocks.filter((block) => block.type === "tool_result").map((block) => [block.tool_use_id, block]));
  const result = all.findLast((event) => event.type === "result") ?? null;

  const toolCalls = uses.filter((use) => use.name.startsWith(pluginToolPrefix)).map((use) => {
    const outcome = results.get(use.id);
    const failed = outcome !== undefined && (outcome.is_error === true || reportsFailure(resultText(outcome.content)));
    return { operation: use.name.slice(pluginToolPrefix.length), failed };
  });

  const denied = new Map((result?.permission_denials ?? []).map((each) => [each.tool_use_id, { by: "Claude permissions", name: each.tool_name }]));
  for (const use of uses) {
    const by = refusal(use, results.get(use.id));
    if (by !== null && !denied.has(use.id)) denied.set(use.id, { by, name: use.name });
  }

  return {
    init: all.find((event) => event.type === "system" && event.subtype === "init") ?? null,
    result,
    toolCalls,
    toolUses: uses.length,
    subagents: uses.filter((use) => use.name === "Agent" || use.name === "Task").length,
    denied: [...denied.values()],
  };
}
