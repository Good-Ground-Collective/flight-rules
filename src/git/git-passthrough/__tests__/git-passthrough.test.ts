import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { NodeGitPassthrough } from "../git-passthrough.js";

const fakeSpawn = (exit: { code: number | null; signal: NodeJS.Signals | null }) =>
  vi.fn(() => {
    const child = new EventEmitter();
    queueMicrotask(() => child.emit("close", exit.code, exit.signal));
    return child;
  });

describe("NodeGitPassthrough", () => {
  it("runs git with inherited stdio and resolves to its exit code", async () => {
    const spawn = fakeSpawn({ code: 3, signal: null });
    const code = await new NodeGitPassthrough({ cwd: "/repo", env: {}, spawn: spawn as never }).run(["status"]);
    expect(code).toBe(3);
    expect(spawn).toHaveBeenCalledWith("git", ["status"], { stdio: "inherit", env: {}, cwd: "/repo" });
  });

  it("reports a signal death as a failure", async () => {
    const spawn = fakeSpawn({ code: null, signal: "SIGKILL" });
    expect(await new NodeGitPassthrough({ spawn: spawn as never }).run(["status"])).toBe(128);
  });

  it("rejects when git cannot be started", async () => {
    const spawn = vi.fn(() => {
      const child = new EventEmitter();
      queueMicrotask(() => child.emit("error", new Error("ENOENT")));
      return child;
    });
    await expect(new NodeGitPassthrough({ spawn: spawn as never }).run(["status"])).rejects.toThrow("ENOENT");
  });
});
