import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SessionPresenceStore, sessionPresenceTouchIntervalMs, sessionPresenceWindowMs } from "../session-presence-store.js";

const directories: string[] = [];
const state = (): string => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "flight-rules-presence-")));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

const toolCall = (sessionId: string, cwd: string, agentId?: string) => ({
  hook_event_name: "PostToolUse",
  session_id: sessionId,
  cwd,
  ...(agentId === undefined ? {} : { agent_id: agentId }),
});

describe("SessionPresenceStore", () => {
  const setup = () => {
    let clock = Date.parse("2026-12-10T10:00:00Z");
    const store = new SessionPresenceStore({ env: { XDG_STATE_HOME: state() }, now: () => clock });
    return { store, advance: (ms: number) => (clock += ms) };
  };

  it("records the directory of every session and sub-agent that makes a tool call", () => {
    const { store } = setup();

    store.handle("claude-code", toolCall("s1", "/work/a"));
    store.handle("claude-code", toolCall("s1", "/work/b", "agent-1"));
    store.handle("codex", toolCall("s2", "/work/c"));

    expect(store.activeDirectories().sort()).toEqual(["/work/a", "/work/b", "/work/c"]);
  });

  it("follows a session that changes directory at once, and throttles rewrites otherwise", () => {
    const { store, advance } = setup();
    store.handle("claude-code", toolCall("s1", "/work/a"));

    advance(sessionPresenceTouchIntervalMs - 1);
    store.handle("claude-code", toolCall("s1", "/work/b"));

    expect(store.activeDirectories()).toEqual(["/work/b"]);
  });

  it("stops reporting a session that has been silent for the window", () => {
    const { store, advance } = setup();
    store.handle("claude-code", toolCall("s1", "/work/a"));

    advance(sessionPresenceWindowMs - 1000);
    expect(store.activeDirectories()).toEqual(["/work/a"]);

    advance(2000);
    expect(store.activeDirectories()).toEqual([]);
  });

  it("refreshes the window on each tool call", () => {
    const { store, advance } = setup();
    store.handle("claude-code", toolCall("s1", "/work/a"));
    advance(sessionPresenceWindowMs - 1000);
    store.handle("claude-code", toolCall("s1", "/work/a"));
    advance(sessionPresenceWindowMs - 1000);

    expect(store.activeDirectories()).toEqual(["/work/a"]);
  });

  it("drops only the stopping sub-agent on SubagentStop, leaving the main session and sibling agents", () => {
    const { store } = setup();
    store.handle("claude-code", toolCall("s1", "/work/main"));
    store.handle("claude-code", toolCall("s1", "/work/a", "agent-1"));
    store.handle("claude-code", toolCall("s1", "/work/b", "agent-2"));

    store.handle("claude-code", { hook_event_name: "SubagentStop", session_id: "s1", agent_id: "agent-1" });

    expect(store.activeDirectories().sort()).toEqual(["/work/b", "/work/main"]);
  });

  it("removes nothing on a SubagentStop without an agent id", () => {
    const { store } = setup();
    store.handle("claude-code", toolCall("s1", "/work/main"));
    store.handle("claude-code", toolCall("s1", "/work/a", "agent-1"));

    store.handle("claude-code", { hook_event_name: "SubagentStop", session_id: "s1" });

    expect(store.activeDirectories().sort()).toEqual(["/work/a", "/work/main"]);
  });

  it("drops a session and its sub-agents on SessionEnd, leaving other sessions", () => {
    const { store } = setup();
    store.handle("claude-code", toolCall("s1", "/work/a"));
    store.handle("claude-code", toolCall("s1", "/work/b", "agent-1"));
    store.handle("claude-code", toolCall("s2", "/work/c"));

    store.handle("claude-code", { hook_event_name: "SessionEnd", session_id: "s1" });

    expect(store.activeDirectories()).toEqual(["/work/c"]);
  });

  it("ignores payloads without an absolute cwd and never throws on garbage", () => {
    const { store } = setup();

    store.handle("claude-code", toolCall("s1", "relative/path"));
    store.handle("claude-code", { hook_event_name: "PostToolUse", session_id: "s1" });
    store.handle("claude-code", "not an object");

    expect(store.activeDirectories()).toEqual([]);
    expect(existsSync(store.folder()) ? readdirSync(store.folder()) : []).toEqual([]);
  });
});
