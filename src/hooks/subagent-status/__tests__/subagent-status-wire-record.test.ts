import { describe, expect, it } from "vitest";
import { subagentStatus, validateSubagentStatus, type SubagentStatus } from "@good-ground-collective/agentic-communication-standards";
import { SubagentStatusWireRecord } from "../subagent-status-wire-record.js";

const record: SubagentStatus = {
  v: 1,
  harness: "codex",
  hcTerminal: "terminal-7",
  sessionId: "session-1",
  agentId: "agent-a",
  agentType: "reviewer",
  description: "Review the change",
  ticket: "PROJ-123",
  status: "done",
  cwd: "/work",
  startedAt: "2026-11-03T13:00:00Z",
  updatedAt: "2026-11-03T13:30:00Z",
  endedAt: "2026-11-03T13:45:00Z",
};

describe("SubagentStatusWireRecord", () => {
  it("writes a camelCase record under its snake_case wire keys, and the standards accept the result", () => {
    const wire = SubagentStatusWireRecord.toWire(record);

    expect(Object.keys(wire).sort()).toEqual(Object.keys(subagentStatus.schema.in.shape).sort());
    expect(wire).toMatchObject({ hc_terminal: "terminal-7", session_id: "session-1", started_at: record.startedAt, ended_at: record.endedAt });
    expect(validateSubagentStatus(wire).ok).toBe(true);
  });

  it("keeps an unknown wire key and the file's own key order when it restores the parsed record", () => {
    const raw = { pane: "left", ended_at: null, v: 1, session_id: "session-1", status: "working" };
    const parsed = { ...record, endedAt: null, status: "working" } as SubagentStatus;

    const restored = SubagentStatusWireRecord.fromWire(raw, parsed);

    expect(Object.keys(restored).slice(0, 5)).toEqual(["pane", "endedAt", "v", "sessionId", "status"]);
    expect(restored).toHaveProperty("pane", undefined);
    expect(restored).toMatchObject(parsed);
  });

  it("drops a stray camelCase key that sits beside its wire key", () => {
    const raw = { v: 1, session_id: "session-1", sessionId: "stray" };

    const restored = SubagentStatusWireRecord.fromWire(raw, record);

    expect(Object.keys(restored)).toEqual(["v", "sessionId", ...Object.keys(record).filter((key) => key !== "v" && key !== "sessionId")]);
    expect(restored.sessionId).toBe("session-1");
  });

  it.each([null, "not an object", 42])("returns the parsed record unchanged when the raw value is %j", (raw) => {
    expect(SubagentStatusWireRecord.fromWire(raw, record)).toBe(record);
  });
});
