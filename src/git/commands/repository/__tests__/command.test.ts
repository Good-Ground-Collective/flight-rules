import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CloneLocator } from "../../../clone-locator/clone-locator.js";
import type { CloneLocation } from "../../../clone-locator/clone-locator.schema.js";
import { DefaultRepositoryOperations } from "../../../../operations/repository-operations.js";
import { LaunchOperationAccessPolicy, MapOperationRegistry } from "../../../../operations/operation-registry.js";
import { createRepositoryCommand } from "../command.js";

describe("flight-rules repository locate", () => {
  let stdout: string[];
  const locate = vi.fn<CloneLocator["locate"]>();

  const run = async (...args: string[]): Promise<void> => {
    const registry = new MapOperationRegistry({
      operations: new DefaultRepositoryOperations({ getCloneLocator: () => ({ locate }) }).operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read"] }),
    });
    await createRepositoryCommand(registry).parseAsync(["locate", ...args], { from: "user" });
  };

  beforeEach(() => {
    stdout = [];
    locate.mockReset();
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => (stdout.push(String(chunk)), true));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const results: Array<[string, CloneLocation]> = [
    ["found", { repository: "acme/widget", status: "found", paths: ["/home/dev/acme/widget"] }],
    ["missing", { repository: "acme/widget", status: "missing", paths: [] }],
    ["ambiguous", { repository: "acme/widget", status: "ambiguous", paths: ["/a/widget", "/b/widget"] }],
  ];

  it.each(results)("prints one newline-terminated JSON line for a %s result", async (_status, location) => {
    locate.mockResolvedValue(location);

    await run("acme/widget");

    expect(locate).toHaveBeenCalledWith("acme/widget");
    expect(stdout).toHaveLength(1);
    const output = stdout[0] ?? "";
    expect(output.endsWith("\n")).toBe(true);
    expect(output.slice(0, -1)).not.toContain("\n");
    expect(JSON.parse(output)).toEqual(location);
  });

  it("rejects a malformed slug without locating or printing", async () => {
    await expect(run("acme")).rejects.toThrow();

    expect(locate).not.toHaveBeenCalled();
    expect(stdout).toEqual([]);
  });
});
