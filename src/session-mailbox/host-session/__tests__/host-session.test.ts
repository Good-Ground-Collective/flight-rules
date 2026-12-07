import { describe, expect, it } from "vitest";
import { EnvHostSession } from "../host-session.js";

const session = new EnvHostSession();

describe("EnvHostSession", () => {
  it("prefers the flag, then the Claude Code id, then the Codex session id", () => {
    const env = { CLAUDE_CODE_SESSION_ID: "claude-1", CODEX_SESSION_ID: "codex-1" };
    expect(session.resolve({ flag: "flag-1", env })).toBe("flag-1");
    expect(session.resolve({ env })).toBe("claude-1");
    expect(session.resolve({ env: { CODEX_SESSION_ID: "codex-1" } })).toBe("codex-1");
  });

  it("never reads CODEX_THREAD_ID", () => {
    expect(session.resolve({ env: { CODEX_THREAD_ID: "child-thread" } })).toBeUndefined();
    expect(session.resolve({ env: { CODEX_THREAD_ID: "child-thread", CODEX_SESSION_ID: "root" } })).toBe("root");
  });

  it("treats empty values as unset", () => {
    expect(session.resolve({ flag: "", env: { CLAUDE_CODE_SESSION_ID: " ", CODEX_SESSION_ID: "codex-1" } })).toBe("codex-1");
  });
});
