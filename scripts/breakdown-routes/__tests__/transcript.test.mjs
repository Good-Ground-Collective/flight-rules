import { describe, expect, it } from "vitest";
import { readTranscript } from "../transcript.mjs";

const tool = "mcp__plugin_flight-rules_flight-rules__";

const use = (id, name, input = {}, parent = null) => ({ type: "assistant", parent_tool_use_id: parent, message: { content: [{ type: "tool_use", id, name, input }] } });

const outcome = (id, content, isError = false) => ({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error: isError }] } });

const transcript = (...events) => readTranscript(events.map((event) => JSON.stringify(event)).join("\n"));

describe("a session's transcript", () => {
  it("reads the tool calls, all tool uses and the subagents started, and no command", () => {
    const read = transcript(use("a", `${tool}epic-get`), use("b", "Bash", { command: "flight-rules epic get 1" }), use("c", "Agent"), use("d", "Bash", { command: "ls" }, "c"));

    expect(read).toMatchObject({ toolCalls: [{ operation: "epic-get", failed: false }], toolUses: 4, subagents: 1 });
  });

  it("marks a tool call failed when its result is an error or partial", () => {
    const read = transcript(
      use("a", `${tool}ticket-create`),
      outcome("a", [{ type: "text", text: '{"status":"error"}' }], true),
      use("b", `${tool}ticket-create`),
      outcome("b", [{ type: "text", text: '{"status":"partial"}' }]),
      use("c", `${tool}ticket-create`),
      outcome("c", '{"status":"success"}'),
    );

    expect(read.toolCalls.map(({ failed }) => failed)).toEqual([true, true, false]);
    expect(read.denied).toEqual([]);
  });

  it("finds a refusal in the result's list and in a subagent's tool results, once each", () => {
    const read = transcript(
      use("a", "WebFetch"),
      outcome("a", "Permission to use WebFetch has been denied", true),
      use("b", "Write", {}, "x"),
      outcome("b", "Claude requested permissions to write, but you haven't granted it yet", true),
      use("c", `${tool}pr-merge`),
      outcome("c", "<tool_use_error>Error: No such tool available: x</tool_use_error>", true),
      { type: "result", subtype: "success", permission_denials: [{ tool_use_id: "a", tool_name: "WebFetch" }] },
    );

    expect(read.denied).toEqual([
      { by: "Claude permissions", name: "WebFetch" },
      { by: "Claude permissions", name: "Write" },
      { by: "flight-rules server", name: `${tool}pr-merge` },
    ]);
  });

  it("reads no refusal from the text of a call that succeeded", () => {
    expect(transcript(use("a", "Read"), outcome("a", "Permission to use X has been denied")).denied).toEqual([]);
  });
});
