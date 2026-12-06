import { afterEach, describe, expect, it, vi } from "vitest";
import { createMissionCommand } from "../command.js";

const unused = (): never => {
  throw new Error("not used by start and stop");
};

const run = async (args: string[]): Promise<string> => {
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    await createMissionCommand(unused, unused).parseAsync(args, { from: "user" });
    return write.mock.calls.map(([chunk]) => String(chunk)).join("");
  } finally {
    write.mockRestore();
  }
};

afterEach(() => vi.restoreAllMocks());

describe("createMissionCommand", () => {
  it("acknowledges a start for an epic and an initiative", async () => {
    expect(JSON.parse(await run(["start", "epic", "352"]))).toEqual({ mission: "started", scope: "epic", id: "352" });
    expect(JSON.parse(await run(["start", "initiative", "FRT-9"]))).toEqual({ mission: "started", scope: "initiative", id: "FRT-9" });
  });

  it("acknowledges a stop", async () => {
    expect(JSON.parse(await run(["stop"]))).toEqual({ mission: "stopped" });
  });

  it("rejects an unknown scope, a missing id and an invalid id", async () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(run(["start", "sprint", "1"])).rejects.toThrow();
    await expect(run(["start", "epic"])).rejects.toThrow();
    await expect(run(["start", "epic", "a b"])).rejects.toThrow(/Invalid mission id/);
  });
});
